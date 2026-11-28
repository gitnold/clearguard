import anchorModule from "@coral-xyz/anchor";

// Mocha loads this file as native ESM; the CJS Anchor package exposes its
// exports on the default object, not as named ESM exports.
const anchor = anchorModule as typeof import("@coral-xyz/anchor");
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  createAssociatedTokenAccount,
  createMint,
  getAccount,
  getAssociatedTokenAddress,
  mintTo,
} from "@solana/spl-token";
import { assert } from "chai";

const TOKEN_DECIMALS = 6;
const INITIAL_VAULT_BALANCE = 10_000_000n;
const PER_TX_CAP = 2_000_000n;
const DAILY_CAP = 3_000_000n;

describe("clearguard policy vault", function () {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);
  const program = anchor.workspace.Clearguard;

  async function expectProgramError(
    action: Promise<unknown>,
    expectedCode: string,
  ) {
    try {
      await action;
      assert.fail(`Expected ${expectedCode}, but the instruction succeeded`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      assert.include(message, expectedCode, message);
    }
  }

  async function createVault(timelockSeconds = 0) {
    const owner = anchor.web3.Keypair.generate();
    const operator = anchor.web3.Keypair.generate();
    const recipient = anchor.web3.Keypair.generate();
    const unlistedRecipient = anchor.web3.Keypair.generate();

    const airdrop = await provider.connection.requestAirdrop(
      owner.publicKey,
      3 * anchor.web3.LAMPORTS_PER_SOL,
    );
    const latestBlockhash = await provider.connection.getLatestBlockhash();
    await provider.connection.confirmTransaction(
      { signature: airdrop, ...latestBlockhash },
      "confirmed",
    );

    const mint = await createMint(
      provider.connection,
      owner,
      owner.publicKey,
      null,
      TOKEN_DECIMALS,
    );
    const ownerTokenAccount = await createAssociatedTokenAccount(
      provider.connection,
      owner,
      mint,
      owner.publicKey,
    );
    const recipientTokenAccount = await createAssociatedTokenAccount(
      provider.connection,
      owner,
      mint,
      recipient.publicKey,
    );
    const unlistedTokenAccount = await createAssociatedTokenAccount(
      provider.connection,
      owner,
      mint,
      unlistedRecipient.publicKey,
    );
    await mintTo(
      provider.connection,
      owner,
      mint,
      ownerTokenAccount,
      owner,
      INITIAL_VAULT_BALANCE,
    );

    const [vault] = anchor.web3.PublicKey.findProgramAddressSync(
      [Buffer.from("vault"), owner.publicKey.toBuffer()],
      program.programId,
    );
    const vaultTokenAccount = await getAssociatedTokenAddress(mint, vault, true);
    const allowlist = Array.from(
      { length: 8 },
      (_, index) => (index === 0 ? recipient.publicKey : anchor.web3.PublicKey.default),
    );

    await program.methods
      .initializeVault(
        new anchor.BN(PER_TX_CAP.toString()),
        new anchor.BN(DAILY_CAP.toString()),
        allowlist,
        new anchor.BN(timelockSeconds),
        operator.publicKey,
      )
      .accounts({
        owner: owner.publicKey,
        vault,
        mint,
        vaultTokenAccount,
        tokenProgram: TOKEN_PROGRAM_ID,
        associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
        systemProgram: anchor.web3.SystemProgram.programId,
      })
      .signers([owner])
      .rpc();

    return {
      owner,
      operator,
      recipient,
      unlistedRecipient,
      mint,
      vault,
      vaultTokenAccount,
      ownerTokenAccount,
      recipientTokenAccount,
      unlistedTokenAccount,
    };
  }

  async function deposit(
    state: Awaited<ReturnType<typeof createVault>>,
    amount = INITIAL_VAULT_BALANCE,
  ) {
    await program.methods
      .depositTokens(new anchor.BN(amount.toString()))
      .accounts({
        owner: state.owner.publicKey,
        vault: state.vault,
        mint: state.mint,
        ownerTokenAccount: state.ownerTokenAccount,
        vaultTokenAccount: state.vaultTokenAccount,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .signers([state.owner])
      .rpc();
  }

  async function executeTransfer(
    state: Awaited<ReturnType<typeof createVault>>,
    recipientTokenAccount = state.recipientTokenAccount,
    amount = 1_000_000n,
    operator = state.operator,
  ) {
    return program.methods
      .executeTransfer(new anchor.BN(amount.toString()))
      .accounts({
        operator: operator.publicKey,
        vault: state.vault,
        mint: state.mint,
        vaultTokenAccount: state.vaultTokenAccount,
        recipientTokenAccount,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .signers([operator])
      .rpc();
  }

  it("initializes and deposits into the vault PDA token account", async () => {
    const state = await createVault();
    await deposit(state, 2_500_000n);

    const vaultTokens = await getAccount(
      provider.connection,
      state.vaultTokenAccount,
    );
    const ownerTokens = await getAccount(
      provider.connection,
      state.ownerTokenAccount,
    );
    assert.equal(vaultTokens.amount, 2_500_000n);
    assert.equal(ownerTokens.amount, INITIAL_VAULT_BALANCE - 2_500_000n);
  });

  it("executes an allowlisted transfer and records the daily spend", async () => {
    const state = await createVault();
    await deposit(state);
    await executeTransfer(state);

    const vault = await program.account.policyVault.fetch(state.vault);
    const recipientTokens = await getAccount(
      provider.connection,
      state.recipientTokenAccount,
    );
    assert.equal(vault.spentToday.toString(), "1000000");
    assert.equal(recipientTokens.amount, 1_000_000n);
  });

  it("rejects a transfer above the per-transaction cap", async () => {
    const state = await createVault();
    await deposit(state);
    await expectProgramError(
      executeTransfer(state, state.recipientTokenAccount, PER_TX_CAP + 1n),
      "OverPerTxCap",
    );
    const vault = await program.account.policyVault.fetch(state.vault);
    assert.equal(vault.spentToday.toString(), "0");
  });

  it("rejects a recipient outside the allowlist", async () => {
    const state = await createVault();
    await deposit(state);
    await expectProgramError(
      executeTransfer(state, state.unlistedTokenAccount),
      "RecipientNotAllowed",
    );
  });

  it("enforces the daily cap across separate transfers", async () => {
    const state = await createVault();
    await deposit(state);
    await executeTransfer(state, state.recipientTokenAccount, 1_500_000n);
    await executeTransfer(state, state.recipientTokenAccount, 1_500_000n);
    await expectProgramError(
      executeTransfer(state, state.recipientTokenAccount, 1n),
      "OverDailyCap",
    );
    const vault = await program.account.policyVault.fetch(state.vault);
    assert.equal(vault.spentToday.toString(), DAILY_CAP.toString());
  });

  it("blocks operator transfers while frozen and allows them after unfreeze", async () => {
    const state = await createVault();
    await deposit(state);
    await program.methods
      .freeze()
      .accounts({ owner: state.owner.publicKey, vault: state.vault })
      .signers([state.owner])
      .rpc();
    await expectProgramError(executeTransfer(state), "Frozen");

    await program.methods
      .unfreeze()
      .accounts({ owner: state.owner.publicKey, vault: state.vault })
      .signers([state.owner])
      .rpc();
    await executeTransfer(state);
  });

  it("rejects a transfer signed by a non-operator", async () => {
    const state = await createVault();
    await deposit(state);
    await expectProgramError(
      executeTransfer(
        state,
        state.recipientTokenAccount,
        1_000_000n,
        anchor.web3.Keypair.generate(),
      ),
      "Unauthorized",
    );
  });

  it("allows only the owner to freeze the vault", async () => {
    const state = await createVault();
    const attacker = anchor.web3.Keypair.generate();
    await expectProgramError(
      program.methods
        .freeze()
        .accounts({ owner: attacker.publicKey, vault: state.vault })
        .signers([attacker])
        .rpc(),
      "ConstraintSeeds",
    );
  });

  it("allows the owner to withdraw vault funds back to their token account", async () => {
    const state = await createVault();
    await deposit(state, 2_500_000n);
    await program.methods
      .withdrawToOwner(new anchor.BN(1_000_000))
      .accounts({
        owner: state.owner.publicKey,
        vault: state.vault,
        mint: state.mint,
        vaultTokenAccount: state.vaultTokenAccount,
        ownerTokenAccount: state.ownerTokenAccount,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .signers([state.owner])
      .rpc();

    const vaultTokens = await getAccount(
      provider.connection,
      state.vaultTokenAccount,
    );
    const ownerTokens = await getAccount(
      provider.connection,
      state.ownerTokenAccount,
    );
    assert.equal(vaultTokens.amount, 1_500_000n);
    assert.equal(ownerTokens.amount, INITIAL_VAULT_BALANCE - 1_500_000n);
  });

  it("requires the policy timelock before applying a cap and allowlist change", async () => {
    const state = await createVault(2);
    const nextPerTxCap = 1_000_000n;
    const nextDailyCap = 2_000_000n;
    const nextAllowlist = Array.from(
      { length: 8 },
      (_, index) =>
        index === 0
          ? state.unlistedRecipient.publicKey
          : anchor.web3.PublicKey.default,
    );

    await program.methods
      .proposePolicyChange(
        [
          new anchor.BN(nextPerTxCap.toString()),
          new anchor.BN(nextDailyCap.toString()),
        ],
        nextAllowlist,
      )
      .accounts({ owner: state.owner.publicKey, vault: state.vault })
      .signers([state.owner])
      .rpc();

    const applyChange = () =>
      program.methods
        .applyPolicyChange()
        .accounts({ owner: state.owner.publicKey, vault: state.vault })
        .signers([state.owner])
        .rpc();
    await expectProgramError(applyChange(), "TimelockNotElapsed");
    await new Promise((resolve) => setTimeout(resolve, 2_200));
    await applyChange();

    const vault = await program.account.policyVault.fetch(state.vault);
    assert.equal(vault.perTxCap.toString(), nextPerTxCap.toString());
    assert.equal(vault.dailyCap.toString(), nextDailyCap.toString());
    assert.equal(vault.allowlist[0].toBase58(), state.unlistedRecipient.publicKey.toBase58());
  });

  it("lets the owner rotate the operator immediately", async () => {
    const state = await createVault();
    await deposit(state);
    const nextOperator = anchor.web3.Keypair.generate();

    await program.methods
      .setOperator(nextOperator.publicKey)
      .accounts({ owner: state.owner.publicKey, vault: state.vault })
      .signers([state.owner])
      .rpc();

    const vault = await program.account.policyVault.fetch(state.vault);
    assert.equal(vault.operator.toBase58(), nextOperator.publicKey.toBase58());
    await expectProgramError(executeTransfer(state), "Unauthorized");
    await executeTransfer(state, state.recipientTokenAccount, 1_000_000n, nextOperator);
  });

  it("lets the owner cancel a pending policy change", async () => {
    const state = await createVault(3_600);
    const nextAllowlist = Array.from(
      { length: 8 },
      (_, index) =>
        index === 0 ? state.unlistedRecipient.publicKey : anchor.web3.PublicKey.default,
    );
    await program.methods
      .proposePolicyChange(
        [new anchor.BN("1000000"), new anchor.BN("2000000")],
        nextAllowlist,
      )
      .accounts({ owner: state.owner.publicKey, vault: state.vault })
      .signers([state.owner])
      .rpc();
    assert.isTrue(
      (await program.account.policyVault.fetch(state.vault)).pending.active,
    );

    await program.methods
      .cancelPolicyChange()
      .accounts({ owner: state.owner.publicKey, vault: state.vault })
      .signers([state.owner])
      .rpc();

    const vault = await program.account.policyVault.fetch(state.vault);
    assert.isFalse(vault.pending.active);
    assert.equal(vault.perTxCap.toString(), PER_TX_CAP.toString());
    await expectProgramError(
      program.methods
        .applyPolicyChange()
        .accounts({ owner: state.owner.publicKey, vault: state.vault })
        .signers([state.owner])
        .rpc(),
      "NoPendingChange",
    );
  });

  it("rejects zero-amount transfers", async () => {
    const state = await createVault();
    await deposit(state);
    await expectProgramError(executeTransfer(state, state.recipientTokenAccount, 0n), "ZeroAmount");
  });

  it("lets the owner withdraw even while transfers are frozen", async () => {
    const state = await createVault();
    await deposit(state, 2_500_000n);
    await program.methods
      .freeze()
      .accounts({ owner: state.owner.publicKey, vault: state.vault })
      .signers([state.owner])
      .rpc();
    await expectProgramError(executeTransfer(state), "Frozen");

    await program.methods
      .withdrawToOwner(new anchor.BN("1000000"))
      .accounts({
        owner: state.owner.publicKey,
        vault: state.vault,
        mint: state.mint,
        vaultTokenAccount: state.vaultTokenAccount,
        ownerTokenAccount: state.ownerTokenAccount,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .signers([state.owner])
      .rpc();
    const vaultTokens = await getAccount(provider.connection, state.vaultTokenAccount);
    assert.equal(vaultTokens.amount, 1_500_000n);
  });
});
