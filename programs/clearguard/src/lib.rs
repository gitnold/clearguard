use anchor_lang::prelude::*;
use anchor_spl::{
    associated_token::AssociatedToken,
    token::{self, Mint, Token, TokenAccount, Transfer},
};

declare_id!("9p76d8FbQMSfsRid1NUokJEbTAwWfon55SbsA8QZhGGK");

pub const MAX_ALLOWLIST: usize = 8;
pub const DAY_SECONDS: i64 = 86_400;
pub const MAX_TIMELOCK_SECONDS: i64 = 30 * DAY_SECONDS;
pub const VAULT_SPACE: usize = 684;

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Default)]
pub struct PendingChange {
    pub new_per_tx_cap: u64,
    pub new_daily_cap: u64,
    pub new_allowlist: [Pubkey; MAX_ALLOWLIST],
    pub eta: i64,
    pub active: bool,
}

#[account]
pub struct PolicyVault {
    pub owner: Pubkey,
    pub operator: Pubkey,
    pub mint: Pubkey,
    pub per_tx_cap: u64,
    pub daily_cap: u64,
    pub spent_today: u64,
    pub window_start: i64,
    pub allowlist: [Pubkey; MAX_ALLOWLIST],
    pub allowlist_len: u8,
    pub frozen: bool,
    pub timelock_secs: i64,
    pub pending: PendingChange,
    pub bump: u8,
}

#[program]
pub mod clearguard {
    use super::*;

    pub fn initialize_vault(
        ctx: Context<InitializeVault>,
        per_tx_cap: u64,
        daily_cap: u64,
        allowlist: [Pubkey; MAX_ALLOWLIST],
        timelock_secs: i64,
        operator: Pubkey,
    ) -> Result<()> {
        let allowlist_len = validate_allowlist(&allowlist)?;
        validate_caps(per_tx_cap, daily_cap)?;
        require!(
            timelock_secs >= 0 && timelock_secs <= MAX_TIMELOCK_SECONDS,
            ErrorCode::InvalidTimelock
        );
        require!(operator != Pubkey::default(), ErrorCode::InvalidOperator);

        let vault = &mut ctx.accounts.vault;
        vault.owner = ctx.accounts.owner.key();
        vault.operator = operator;
        vault.mint = ctx.accounts.mint.key();
        vault.per_tx_cap = per_tx_cap;
        vault.daily_cap = daily_cap;
        vault.spent_today = 0;
        vault.window_start = Clock::get()?.unix_timestamp;
        vault.allowlist = allowlist;
        vault.allowlist_len = allowlist_len;
        vault.frozen = false;
        vault.timelock_secs = timelock_secs;
        vault.pending = PendingChange::default();
        vault.bump = ctx.bumps.vault;

        emit!(VaultInitialized {
            vault: vault.key(),
            owner: vault.owner,
            operator,
        });
        Ok(())
    }

    pub fn deposit_tokens(ctx: Context<DepositTokens>, amount: u64) -> Result<()> {
        require!(amount > 0, ErrorCode::ZeroAmount);
        token::transfer(
            CpiContext::new(
                ctx.accounts.token_program.key(),
                Transfer {
                    from: ctx.accounts.owner_token_account.to_account_info(),
                    to: ctx.accounts.vault_token_account.to_account_info(),
                    authority: ctx.accounts.owner.to_account_info(),
                },
            ),
            amount,
        )?;

        emit!(TokensDeposited {
            vault: ctx.accounts.vault.key(),
            owner: ctx.accounts.owner.key(),
            amount,
        });
        Ok(())
    }

    pub fn execute_transfer(ctx: Context<ExecuteTransfer>, amount: u64) -> Result<()> {
        let recipient_owner = ctx.accounts.recipient_token_account.owner;
        record_transfer(
            &mut ctx.accounts.vault,
            recipient_owner,
            amount,
            Clock::get()?.unix_timestamp,
        )?;

        let owner = ctx.accounts.vault.owner;
        let bump = [ctx.accounts.vault.bump];
        let seeds: &[&[u8]] = &[b"vault", owner.as_ref(), &bump];
        token::transfer(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.key(),
                Transfer {
                    from: ctx.accounts.vault_token_account.to_account_info(),
                    to: ctx.accounts.recipient_token_account.to_account_info(),
                    authority: ctx.accounts.vault.to_account_info(),
                },
                &[seeds],
            ),
            amount,
        )?;

        emit!(TransferExecuted {
            vault: ctx.accounts.vault.key(),
            amount,
            recipient: recipient_owner,
        });
        Ok(())
    }

    pub fn withdraw_to_owner(ctx: Context<WithdrawToOwner>, amount: u64) -> Result<()> {
        require!(amount > 0, ErrorCode::ZeroAmount);
        let owner = ctx.accounts.vault.owner;
        let bump = [ctx.accounts.vault.bump];
        let seeds: &[&[u8]] = &[b"vault", owner.as_ref(), &bump];
        token::transfer(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.key(),
                Transfer {
                    from: ctx.accounts.vault_token_account.to_account_info(),
                    to: ctx.accounts.owner_token_account.to_account_info(),
                    authority: ctx.accounts.vault.to_account_info(),
                },
                &[seeds],
            ),
            amount,
        )?;

        emit!(TokensWithdrawn {
            vault: ctx.accounts.vault.key(),
            owner,
            amount,
        });
        Ok(())
    }

    pub fn propose_policy_change(
        ctx: Context<OwnerVault>,
        new_caps: [u64; 2],
        new_allowlist: [Pubkey; MAX_ALLOWLIST],
    ) -> Result<()> {
        validate_caps(new_caps[0], new_caps[1])?;
        validate_allowlist(&new_allowlist)?;
        require!(
            !ctx.accounts.vault.pending.active,
            ErrorCode::PendingChangeExists
        );

        let eta = Clock::get()?
            .unix_timestamp
            .checked_add(ctx.accounts.vault.timelock_secs)
            .ok_or(ErrorCode::MathOverflow)?;
        ctx.accounts.vault.pending = PendingChange {
            new_per_tx_cap: new_caps[0],
            new_daily_cap: new_caps[1],
            new_allowlist,
            eta,
            active: true,
        };
        emit!(PolicyChangeProposed {
            vault: ctx.accounts.vault.key(),
            eta,
        });
        Ok(())
    }

    pub fn apply_policy_change(ctx: Context<OwnerVault>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let pending = &ctx.accounts.vault.pending;
        require!(pending.active, ErrorCode::NoPendingChange);
        require!(now >= pending.eta, ErrorCode::TimelockNotElapsed);

        let per_tx_cap = pending.new_per_tx_cap;
        let daily_cap = pending.new_daily_cap;
        let allowlist = pending.new_allowlist;
        let allowlist_len = validate_allowlist(&allowlist)?;
        let vault = &mut ctx.accounts.vault;
        vault.per_tx_cap = per_tx_cap;
        vault.daily_cap = daily_cap;
        vault.allowlist = allowlist;
        vault.allowlist_len = allowlist_len;
        vault.pending = PendingChange::default();
        emit!(PolicyChangeApplied { vault: vault.key() });
        Ok(())
    }

    pub fn cancel_policy_change(ctx: Context<OwnerVault>) -> Result<()> {
        require!(
            ctx.accounts.vault.pending.active,
            ErrorCode::NoPendingChange
        );
        ctx.accounts.vault.pending = PendingChange::default();
        emit!(PolicyChangeCancelled {
            vault: ctx.accounts.vault.key(),
        });
        Ok(())
    }

    pub fn freeze(ctx: Context<OwnerVault>) -> Result<()> {
        ctx.accounts.vault.frozen = true;
        emit!(VaultFrozen {
            vault: ctx.accounts.vault.key(),
        });
        Ok(())
    }

    pub fn unfreeze(ctx: Context<OwnerVault>) -> Result<()> {
        ctx.accounts.vault.frozen = false;
        emit!(VaultUnfrozen {
            vault: ctx.accounts.vault.key(),
        });
        Ok(())
    }

    pub fn set_operator(ctx: Context<OwnerVault>, new_operator: Pubkey) -> Result<()> {
        require!(
            new_operator != Pubkey::default(),
            ErrorCode::InvalidOperator
        );
        ctx.accounts.vault.operator = new_operator;
        emit!(OperatorChanged {
            vault: ctx.accounts.vault.key(),
            operator: new_operator,
        });
        Ok(())
    }
}

fn validate_caps(per_tx_cap: u64, daily_cap: u64) -> Result<()> {
    require!(per_tx_cap > 0, ErrorCode::InvalidCap);
    require!(daily_cap > 0, ErrorCode::InvalidCap);
    require!(per_tx_cap <= daily_cap, ErrorCode::InvalidCap);
    Ok(())
}

fn validate_allowlist(allowlist: &[Pubkey; MAX_ALLOWLIST]) -> Result<u8> {
    let mut length = 0usize;
    let mut saw_empty = false;
    for (index, key) in allowlist.iter().enumerate() {
        if *key == Pubkey::default() {
            saw_empty = true;
            continue;
        }
        require!(!saw_empty, ErrorCode::InvalidAllowlist);
        require!(
            !allowlist[..index].contains(key),
            ErrorCode::InvalidAllowlist
        );
        length += 1;
    }
    require!(length > 0, ErrorCode::InvalidAllowlist);
    Ok(length as u8)
}

fn record_transfer(
    vault: &mut PolicyVault,
    recipient: Pubkey,
    amount: u64,
    now: i64,
) -> Result<()> {
    require!(!vault.frozen, ErrorCode::Frozen);
    require!(amount > 0, ErrorCode::ZeroAmount);
    require!(
        usize::from(vault.allowlist_len) <= MAX_ALLOWLIST,
        ErrorCode::InvalidAllowlist
    );
    require!(
        vault.allowlist[..usize::from(vault.allowlist_len)].contains(&recipient),
        ErrorCode::RecipientNotAllowed
    );
    require!(amount <= vault.per_tx_cap, ErrorCode::OverPerTxCap);

    let window_end = vault
        .window_start
        .checked_add(DAY_SECONDS)
        .ok_or(ErrorCode::MathOverflow)?;
    if now >= window_end {
        vault.window_start = now;
        vault.spent_today = 0;
    }
    let new_spent = vault
        .spent_today
        .checked_add(amount)
        .ok_or(ErrorCode::MathOverflow)?;
    require!(new_spent <= vault.daily_cap, ErrorCode::OverDailyCap);
    vault.spent_today = new_spent;
    Ok(())
}

#[derive(Accounts)]
pub struct InitializeVault<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(
        init,
        payer = owner,
        space = VAULT_SPACE,
        seeds = [b"vault", owner.key().as_ref()],
        bump
    )]
    pub vault: Account<'info, PolicyVault>,
    pub mint: Account<'info, Mint>,
    #[account(
        init,
        payer = owner,
        associated_token::mint = mint,
        associated_token::authority = vault,
        associated_token::token_program = token_program
    )]
    pub vault_token_account: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct DepositTokens<'info> {
    pub owner: Signer<'info>,
    #[account(
        mut,
        seeds = [b"vault", owner.key().as_ref()],
        bump = vault.bump,
        has_one = owner,
        has_one = mint
    )]
    pub vault: Account<'info, PolicyVault>,
    pub mint: Account<'info, Mint>,
    #[account(
        mut,
        token::mint = mint,
        token::authority = owner
    )]
    pub owner_token_account: Account<'info, TokenAccount>,
    #[account(
        mut,
        associated_token::mint = mint,
        associated_token::authority = vault
    )]
    pub vault_token_account: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct ExecuteTransfer<'info> {
    pub operator: Signer<'info>,
    #[account(
        mut,
        seeds = [b"vault", vault.owner.as_ref()],
        bump = vault.bump,
        constraint = vault.operator == operator.key() @ ErrorCode::Unauthorized,
        has_one = mint
    )]
    pub vault: Account<'info, PolicyVault>,
    pub mint: Account<'info, Mint>,
    #[account(
        mut,
        associated_token::mint = mint,
        associated_token::authority = vault
    )]
    pub vault_token_account: Account<'info, TokenAccount>,
    #[account(mut, token::mint = mint)]
    pub recipient_token_account: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct WithdrawToOwner<'info> {
    pub owner: Signer<'info>,
    #[account(
        mut,
        seeds = [b"vault", owner.key().as_ref()],
        bump = vault.bump,
        has_one = owner,
        has_one = mint
    )]
    pub vault: Account<'info, PolicyVault>,
    pub mint: Account<'info, Mint>,
    #[account(
        mut,
        associated_token::mint = mint,
        associated_token::authority = vault
    )]
    pub vault_token_account: Account<'info, TokenAccount>,
    #[account(mut, token::mint = mint, token::authority = owner)]
    pub owner_token_account: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct OwnerVault<'info> {
    pub owner: Signer<'info>,
    #[account(
        mut,
        seeds = [b"vault", owner.key().as_ref()],
        bump = vault.bump,
        has_one = owner
    )]
    pub vault: Account<'info, PolicyVault>,
}

#[event]
pub struct VaultInitialized {
    pub vault: Pubkey,
    pub owner: Pubkey,
    pub operator: Pubkey,
}

#[event]
pub struct TokensDeposited {
    pub vault: Pubkey,
    pub owner: Pubkey,
    pub amount: u64,
}

#[event]
pub struct TokensWithdrawn {
    pub vault: Pubkey,
    pub owner: Pubkey,
    pub amount: u64,
}

#[event]
pub struct TransferExecuted {
    pub vault: Pubkey,
    pub amount: u64,
    pub recipient: Pubkey,
}

#[event]
pub struct PolicyChangeProposed {
    pub vault: Pubkey,
    pub eta: i64,
}

#[event]
pub struct PolicyChangeApplied {
    pub vault: Pubkey,
}

#[event]
pub struct PolicyChangeCancelled {
    pub vault: Pubkey,
}

#[event]
pub struct VaultFrozen {
    pub vault: Pubkey,
}

#[event]
pub struct VaultUnfrozen {
    pub vault: Pubkey,
}

#[event]
pub struct OperatorChanged {
    pub vault: Pubkey,
    pub operator: Pubkey,
}

#[error_code]
pub enum ErrorCode {
    #[msg("Vault is frozen")]
    Frozen,
    #[msg("Transfer exceeds the per-transaction cap")]
    OverPerTxCap,
    #[msg("Transfer exceeds the daily cap")]
    OverDailyCap,
    #[msg("Recipient is not allowlisted")]
    RecipientNotAllowed,
    #[msg("Policy timelock has not elapsed")]
    TimelockNotElapsed,
    #[msg("Only the vault owner may do this")]
    Unauthorized,
    #[msg("There is no pending policy change")]
    NoPendingChange,
    #[msg("Policy caps must be positive and the per-transaction cap cannot exceed the daily cap")]
    InvalidCap,
    #[msg("Allowlist must contain unique recipients followed only by empty entries")]
    InvalidAllowlist,
    #[msg("Timelock must be between zero and thirty days")]
    InvalidTimelock,
    #[msg("Operator must be a nonzero public key")]
    InvalidOperator,
    #[msg("Amount must be greater than zero")]
    ZeroAmount,
    #[msg("A policy change is already pending")]
    PendingChangeExists,
    #[msg("Arithmetic overflow")]
    MathOverflow,
}

#[cfg(test)]
mod tests {
    use super::*;

    fn test_vault() -> PolicyVault {
        let recipient = Pubkey::new_unique();
        let mut allowlist = [Pubkey::default(); MAX_ALLOWLIST];
        allowlist[0] = recipient;
        PolicyVault {
            owner: Pubkey::new_unique(),
            operator: Pubkey::new_unique(),
            mint: Pubkey::new_unique(),
            per_tx_cap: 2_000_000,
            daily_cap: 3_000_000,
            spent_today: 0,
            window_start: 1_000,
            allowlist,
            allowlist_len: 1,
            frozen: false,
            timelock_secs: 5,
            pending: PendingChange::default(),
            bump: 255,
        }
    }

    #[test]
    fn permits_allowlisted_transfer_within_caps() {
        let mut vault = test_vault();
        let recipient = vault.allowlist[0];
        assert!(record_transfer(&mut vault, recipient, 1_000_000, 1_001).is_ok());
        assert_eq!(vault.spent_today, 1_000_000);
    }

    #[test]
    fn rejects_wrong_recipient_and_cap_violations() {
        let mut vault = test_vault();
        assert_eq!(
            record_transfer(&mut vault, Pubkey::new_unique(), 1, 1_001).unwrap_err(),
            ErrorCode::RecipientNotAllowed.into()
        );
        let recipient = vault.allowlist[0];
        assert_eq!(
            record_transfer(&mut vault, recipient, 2_000_001, 1_001).unwrap_err(),
            ErrorCode::OverPerTxCap.into()
        );
        record_transfer(&mut vault, recipient, 2_000_000, 1_001).unwrap();
        assert_eq!(
            record_transfer(&mut vault, recipient, 1_000_001, 1_002).unwrap_err(),
            ErrorCode::OverDailyCap.into()
        );
    }

    #[test]
    fn rejects_frozen_vault_and_resets_expired_window() {
        let mut vault = test_vault();
        let recipient = vault.allowlist[0];
        vault.frozen = true;
        assert_eq!(
            record_transfer(&mut vault, recipient, 1, 1_001).unwrap_err(),
            ErrorCode::Frozen.into()
        );

        vault.frozen = false;
        vault.spent_today = 3_000_000;
        assert!(record_transfer(&mut vault, recipient, 1_000_000, 1_000 + DAY_SECONDS).is_ok());
        assert_eq!(vault.spent_today, 1_000_000);
        assert_eq!(vault.window_start, 1_000 + DAY_SECONDS);
    }

    #[test]
    fn rejects_invalid_caps_and_allowlists() {
        assert!(validate_caps(0, 1).is_err());
        assert!(validate_caps(2, 1).is_err());
        assert!(validate_caps(1, 2).is_ok());

        assert!(validate_allowlist(&[Pubkey::default(); MAX_ALLOWLIST]).is_err());
        let recipient = Pubkey::new_unique();
        let mut duplicate = [Pubkey::default(); MAX_ALLOWLIST];
        duplicate[0] = recipient;
        duplicate[1] = recipient;
        assert!(validate_allowlist(&duplicate).is_err());

        let mut non_contiguous = [Pubkey::default(); MAX_ALLOWLIST];
        non_contiguous[0] = recipient;
        non_contiguous[2] = Pubkey::new_unique();
        assert!(validate_allowlist(&non_contiguous).is_err());
    }
}
