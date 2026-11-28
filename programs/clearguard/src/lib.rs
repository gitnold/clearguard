use anchor_lang::prelude::*;

declare_id!("11111111111111111111111111111111");

pub const MAX_ALLOWLIST: usize = 8;
pub const DAY_SECONDS: i64 = 86_400;
// 8 discriminator + 32 owner + 32 operator + 32 mint + 4x8 caps/spent/window
// + 8x32 allowlist + 1 allowlist_len + 1 frozen + 8 timelock + 281 pending
// + 1 bump = 684 bytes.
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

impl PolicyVault {
    pub fn seeds(owner: &Pubkey) -> [&[u8]; 2] {
        [b"vault", owner.as_ref()]
    }
}

#[program]
pub mod clearguard {
    use super::*;

    /// Phase 2: initialize the PDA and its token ATA, emit VaultInitialized.
    pub fn initialize_vault(
        ctx: Context<InitializeVault>,
        per_tx_cap: u64,
        daily_cap: u64,
        allowlist: [Pubkey; MAX_ALLOWLIST],
        timelock_secs: i64,
        operator: Pubkey,
    ) -> Result<()> {
        let _ = (ctx, per_tx_cap, daily_cap, allowlist, timelock_secs, operator);
        Ok(())
    }

    /// Phase 2: frozen/cap/allowlist checks, daily window reset, PDA-signed CPI.
    pub fn execute_transfer(ctx: Context<ExecuteTransfer>, amount: u64) -> Result<()> {
        let _ = (ctx, amount);
        Ok(())
    }

    /// Phase 2: owner only; pending.eta = now + timelock_secs.
    pub fn propose_policy_change(
        ctx: Context<OwnerVault>,
        new_caps: [u64; 2],
        new_allowlist: [Pubkey; MAX_ALLOWLIST],
    ) -> Result<()> {
        let _ = (ctx, new_caps, new_allowlist);
        Ok(())
    }

    /// Phase 2: owner only; fails before pending.eta.
    pub fn apply_policy_change(ctx: Context<OwnerVault>) -> Result<()> {
        let _ = ctx;
        Ok(())
    }

    /// Phase 2: owner only; clears pending.
    pub fn cancel_policy_change(ctx: Context<OwnerVault>) -> Result<()> {
        let _ = ctx;
        Ok(())
    }

    /// Phase 2: owner only; instant.
    pub fn freeze(ctx: Context<OwnerVault>) -> Result<()> {
        let _ = ctx;
        Ok(())
    }

    /// Phase 2: owner only.
    pub fn unfreeze(ctx: Context<OwnerVault>) -> Result<()> {
        let _ = ctx;
        Ok(())
    }

    /// Phase 2: decide timelock policy and record it in DECISIONS.md.
    pub fn set_operator(ctx: Context<OwnerVault>, new_operator: Pubkey) -> Result<()> {
        let _ = (ctx, new_operator);
        Ok(())
    }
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
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct ExecuteTransfer<'info> {
    pub operator: Signer<'info>,
    #[account(mut)]
    pub vault: Account<'info, PolicyVault>,
    /// CHECK: replace with SPL TokenAccount in Phase 2.
    #[account(mut)]
    pub vault_token_account: UncheckedAccount<'info>,
    /// CHECK: replace with SPL TokenAccount and validate the owner in Phase 2.
    #[account(mut)]
    pub recipient_token_account: UncheckedAccount<'info>,
    /// CHECK: validate against spl_token::ID in Phase 2.
    pub token_program: UncheckedAccount<'info>,
}

#[derive(Accounts)]
pub struct OwnerVault<'info> {
    pub owner: Signer<'info>,
    #[account(mut)]
    pub vault: Account<'info, PolicyVault>,
}

#[event]
pub struct VaultInitialized {
    pub vault: Pubkey,
    pub owner: Pubkey,
    pub operator: Pubkey,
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
}
