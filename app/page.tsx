import { PollarCheckout } from "@/app/components/pollar-checkout";
import { VaultManager } from "@/app/components/vault-manager";

const steps = [
  {
    number: "01",
    title: "Connect with Pollar",
    copy: "Sign in with Google. Your Solana wallet is provisioned without seed phrases or setup friction.",
  },
  {
    number: "02",
    title: "Check before you pay",
    copy: "ClearGuard checks the merchant, token, and amount against your payment policy before checkout.",
  },
  {
    number: "03",
    title: "Approve with confidence",
    copy: "Review the payment, then approve it through Pollar. Sponsored transfer fees can be enabled in the Pollar dashboard.",
  },
];

export default function Home() {
  return (
    <main className="site-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="ClearGuard home">
          <span className="brand-mark">C</span>
          <span>clear<span className="brand-light">guard</span></span>
        </a>
        <nav className="topnav" aria-label="Main navigation">
          <a href="#how-it-works">How it works</a>
          <a href="#vault">Policy vault</a>
          <a href="/agent">Attack drill</a>
          <a href="#checkout" className="nav-cta">Try checkout <span aria-hidden="true">↗</span></a>
        </nav>
      </header>

      <section className="hero">
        <div className="hero-copy">
          <div className="eyebrow"><span className="eyebrow-line" /> PAYMENT SAFETY, BUILT FOR SOLANA</div>
          <h1>Every payment.<br />A little more <em>certain.</em></h1>
          <p className="hero-description">
            A safer checkout for the on-chain world. ClearGuard checks who
            you&apos;re paying and how much, then Pollar makes paying feel simple.
          </p>
          <div className="hero-actions">
            <a className="button button-primary" href="#checkout">Try a protected payment <span aria-hidden="true">↓</span></a>
            <a className="quiet-link" href="/agent">Explore the attack drill <span aria-hidden="true">↗</span></a>
          </div>
          <div className="trust-line">
            <span className="trust-icon">◎</span>
            <span>Powered by Pollar payments on Solana</span>
            <span className="trust-separator">·</span>
            <span>Policy checked before approval</span>
          </div>
        </div>

        <div className="checkout-card" id="checkout">
          <div className="checkout-head">
            <div>
              <span className="card-kicker">CLEAR CHECKOUT</span>
              <h2>Make a payment</h2>
            </div>
            <span className="secure-badge"><span>✓</span> PREFLIGHT ON</span>
          </div>
          <PollarCheckout />
          <div className="checkout-foot">
            <span>Securely processed by</span>
            <strong><span className="pollar-symbol">◉</span> pollar</strong>
          </div>
        </div>
        <div className="hero-orbit orbit-one" />
        <div className="hero-orbit orbit-two" />
      </section>

      <section className="metrics-strip" aria-label="Product principles">
        <div><span className="metric-icon">⌁</span><strong>Before the signature</strong><small>Preflight every checkout</small></div>
        <div><span className="metric-icon">◈</span><strong>Policy, not guesswork</strong><small>Deterministic checks</small></div>
        <div><span className="metric-icon">↗</span><strong>One smooth payment</strong><small>Pollar-powered Solana flow</small></div>
      </section>

      <section className="how-section" id="how-it-works">
        <div className="section-intro">
          <span className="eyebrow"><span className="eyebrow-line" /> SIMPLE BY DESIGN</span>
          <h2>Safer payments,<br />without the friction.</h2>
        </div>
        <div className="steps-grid">
          {steps.map((step) => (
            <article className="step-card" key={step.number}>
              <span className="step-number">{step.number}</span>
              <h3>{step.title}</h3>
              <p>{step.copy}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="vault-section" id="vault">
        <div className="section-intro">
          <span className="eyebrow"><span className="eyebrow-line" /> ON-CHAIN ENFORCEMENT</span>
          <h2>Policy that follows<br />the funds.</h2>
          <p className="hero-description">
            Create a devnet vault, deposit USDC, and let the deployed program
            enforce per-transaction caps, allowlists, freezes, and timelocked
            policy changes. Checkout can opt into this vault path; the direct
            Pollar flow still works.
          </p>
        </div>
        <VaultManager />
      </section>

      <section className="honesty-note">
        <span className="honesty-icon">i</span>
        <p>
          <strong>What this demo protects:</strong> the checkout preflight blocks
          recipients, tokens, and amounts outside the configured policy. The
          deployed devnet vault also enforces caps and allowlists on-chain for
          funds held in that vault. It cannot protect existing external wallets;
          a browser extension is future work. This demo uses server-held
          devnet keypairs and must not be used for real funds.
        </p>
      </section>

      <footer className="footer">
        <a className="brand brand-small" href="/"><span className="brand-mark">C</span><span>clear<span className="brand-light">guard</span></span></a>
        <span>Safer by design. Built on Solana.</span>
        <a href="/agent">Run attack drill ↗</a>
      </footer>
    </main>
  );
}
