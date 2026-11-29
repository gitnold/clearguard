import HeroGlobe from "@/app/components/HeroGlobe";
import { HeroAudio } from "@/app/components/hero-audio";
import { PollarCheckout } from "@/app/components/pollar-checkout";
import { VaultManager } from "@/app/components/vault-manager";

const builtWith = [
  { name: "Pollar", job: "wallet and payments" },
  { name: "Firecrawl", job: "website checks" },
  { name: "ElevenLabs", job: "spoken warnings" },
  { name: "Supabase", job: "saved records" },
  { name: "Solana", job: "the vault" },
];

const helpers = [
  {
    name: "Pollar",
    job: "Sign-in with Google, your wallet, and the payment itself.",
    example: "Example: you sign in with Google and your wallet is ready in seconds. Network fees can be covered for you.",
  },
  {
    name: "Firecrawl",
    job: "Visits the website asking for money and checks it is the real one.",
    example: "Example: a site says it is “Jupiter” but is not linked to Jupiter's real page. Firecrawl notices.",
  },
  {
    name: "ElevenLabs",
    job: "Speaks the warning out loud in plain language.",
    example: "Example: you hear “This site does not match the official one. Do not continue.”",
  },
  {
    name: "Supabase",
    job: "Keeps a saved record of every check.",
    example: "Example: next week you can see why a payment was blocked.",
  },
  {
    name: "Solana vault",
    job: "Holds your money and enforces limits even if you are tricked.",
    example: "Example: even if someone tricks you, a payment over your limit is refused by the blockchain.",
  },
];

const steps = [
  {
    number: "01",
    title: "Sign in with Google.",
    copy: "Pollar creates your wallet. No passwords to remember, no setup.",
  },
  {
    number: "02",
    title: "We check the website.",
    copy: "Firecrawl visits the site asking for payment and compares it with the official one.",
  },
  {
    number: "03",
    title: "We check your rules.",
    copy: "ClearGuard compares who, how much and which coin against the limits you set.",
  },
  {
    number: "04",
    title: "You hear the result.",
    copy: "ElevenLabs reads out a short, calm summary. A risky payment is blocked.",
  },
  {
    number: "05",
    title: "You approve.",
    copy: "Pollar sends the payment. Fees can be covered for you.",
  },
  {
    number: "06",
    title: "It is saved.",
    copy: "Supabase keeps a record you can look back on.",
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
          <a href="#vault">Your vault</a>
          <a href="/agent">Attack drill</a>
          <a href="#checkout" className="nav-cta">Try a payment <span aria-hidden="true">↗</span></a>
        </nav>
      </header>

      <section className="hero">
        <HeroGlobe
          className="hero-globe"
          color="#9aa8a0"
          accent="#b6f36b"
          warn="#ff887d"
        />
        <div className="hero-copy">
          <div className="eyebrow"><span className="eyebrow-line" /> Payment safety for Solana</div>
          <h1>Every payment.<br />A little more <em>certain.</em></h1>
          <p className="hero-description">
            ClearGuard checks who you are paying, and how much, before your money
            moves. Sign in with Google, pay in a few taps, and get a clear yes or no.
          </p>
          <div className="hero-actions">
            <a className="button button-primary" href="#checkout">Try a protected payment <span aria-hidden="true">↓</span></a>
            <HeroAudio />
            <a className="quiet-link" href="/agent">Watch an attack get blocked <span aria-hidden="true">↗</span></a>
          </div>
          <div className="built-with" aria-label="Built with">
            <span className="built-with-label">Built with</span>
            <div className="built-with-items">
              {builtWith.map((item) => (
                <span className="built-with-item" key={item.name}>
                  <strong>{item.name}</strong>
                  <small>{item.job}</small>
                </span>
              ))}
            </div>
          </div>
        </div>

        <div className="checkout-card" id="checkout">
          <div className="checkout-head">
            <div>
              <span className="card-kicker">SAFETY CHECK</span>
              <h2>Make a protected payment</h2>
            </div>
            <span className="secure-badge"><span>✓</span> Safety check on</span>
          </div>
          <PollarCheckout />
          <div className="checkout-foot">
            <span>Wallet and payment by</span>
            <strong><span className="pollar-symbol">◉</span> Pollar</strong>
          </div>
        </div>
      </section>

      <section className="metrics-strip" aria-label="Why ClearGuard">
        <div><span className="metric-icon">⌁</span><strong>Checked before you sign.</strong><small>Every payment is reviewed first.</small></div>
        <div><span className="metric-icon">◈</span><strong>Clear rules, not guesses.</strong><small>The same checks give the same answer every time.</small></div>
        <div><span className="metric-icon">↗</span><strong>One simple payment.</strong><small>Pollar handles sign-in and the transfer.</small></div>
      </section>

      <section className="who-section" id="who-does-what">
        <div className="section-intro">
          <div>
            <span className="eyebrow"><span className="eyebrow-line" /> The helpers</span>
            <h2>Five helpers, one safer payment.</h2>
            <p>Here is what each one does for you.</p>
          </div>
        </div>
        <div className="helper-grid">
          {helpers.map((helper) => (
            <article className="helper-card" key={helper.name}>
              <h3>{helper.name}</h3>
              <p className="helper-job">{helper.job}</p>
              <p className="helper-example">{helper.example}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="how-section" id="how-it-works">
        <div className="section-intro">
          <div>
            <span className="eyebrow"><span className="eyebrow-line" /> How it works</span>
            <h2>Safer payments,<br />without the hassle.</h2>
          </div>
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
          <div>
            <span className="eyebrow"><span className="eyebrow-line" /> Extra protection</span>
            <h2>Your limits live on the blockchain.</h2>
            <p className="hero-description">
              Put money in a ClearGuard vault and the limits are enforced by the
              blockchain itself. A payment over your limit, or to someone you have
              not approved, is refused. Changes to the rules wait behind a timer,
              and you can freeze everything with one click.
            </p>
          </div>
        </div>
        <VaultManager />
      </section>

      <section className="attack-teaser" id="attack-drill">
        <div>
          <span className="eyebrow"><span className="eyebrow-line" /> Attack drill</span>
          <h2>Watch an attack fail.</h2>
          <p>
            We send ClearGuard a fake “claim your free airdrop” page and a tricked
            AI agent. See each one get stopped.
          </p>
        </div>
        <a className="button button-primary" href="/agent">Run the attack drill <span aria-hidden="true">↗</span></a>
      </section>

      <section className="honesty-note">
        <span className="honesty-icon">i</span>
        <p>
          <strong>What this demo does and does not do.</strong> ClearGuard blocks
          payments to the wrong person, in the wrong amount, or from a suspicious
          website. Money in your vault is also protected by the blockchain. It
          cannot protect wallets you already have elsewhere; a browser extension
          for that is planned. This demo runs on a test network with server-held
          keys, so never use real money.
        </p>
      </section>

      <footer className="footer">
        <a className="brand brand-small" href="/"><span className="brand-mark">C</span><span>clear<span className="brand-light">guard</span></span></a>
        <div className="footer-center">
          <span>Safer by design. Built on Solana.</span>
          <small>Built with Pollar (wallet and payments), Firecrawl (website checks), ElevenLabs (spoken warnings) and Supabase (saved records).</small>
        </div>
        <a href="/agent">Run the attack drill ↗</a>
      </footer>
    </main>
  );
}
