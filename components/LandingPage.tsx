import { BackgroundEffects, ThemeToggle } from "@/components/BackgroundEffects";
import { LandingChart } from "@/components/LandingChart";

export function LandingPage() {
  return (
    <>
      <BackgroundEffects />
      <nav className="landing-nav">
        <div className="logo">
          Load<span>Balance</span>
        </div>
        <div className="nav-links">
          <a href="#how">How it works</a>
          <a href="#features">Features</a>
          <a href="#start">Get started</a>
        </div>
        <div className="nav-right">
          <ThemeToggle />
          <a className="nav-signin" href="/login">
            Sign in
          </a>
        </div>
      </nav>

      <section className="hero">
        <div className="copy">
          <h1>
            Every department
            <br />
            is <em>out</em> <em>of</em> <em>balance.</em>
            <br />
            We even it out.
          </h1>
          <p className="sub">
            LoadBalance reads existing faculty assignments, finds who&apos;s over their limit and who has room, and
            proposes the <strong>fewest possible changes</strong> to fix it — checked by a real optimizer, not a
            guess.
          </p>
          <div className="cta-row">
            <a className="btn-primary" href="/register">
              See it balance →
            </a>
            <a className="btn-ghost" href="/demo">
              Explore interactive demo →
            </a>
          </div>
          <p className="hint">move your cursor over the chart — drag the line to set a workload cap</p>
        </div>
        <LandingChart />
      </section>

      <section className="block" id="how">
        <div className="block-header">
          <p className="eyebrow-line">Process</p>
          <h2>
            Four steps from <em>chaos</em> to a published plan
          </h2>
          <p className="block-sub">
            Nothing changes officially until an HOD approves it. Every step is visible, reversible, and logged.
          </p>
        </div>
        <div className="steps">
          <div className="step-row">
            <span className="step-num">01</span>
            <div className="step-body">
              <h3>Upload what already exists</h3>
              <p>
                Current teaching, lab, mentoring, exam and admin assignments come in as-is — no fresh timetable, no
                starting from zero.
              </p>
              <span className="step-tag">Input</span>
            </div>
          </div>
          <div className="step-row">
            <span className="step-num">02</span>
            <div className="step-body">
              <h3>Audit against real limits</h3>
              <p>
                Every faculty member&apos;s total load is checked against their designation&apos;s weekly cap.
                Overloaded and underused staff are flagged instantly.
              </p>
              <span className="step-tag">Calculate</span>
            </div>
          </div>
          <div className="step-row">
            <span className="step-num">03</span>
            <div className="step-body">
              <h3>Simulate the fix</h3>
              <p>
                A constraint solver finds the smallest set of reassignments that brings everyone back within range —
                shown as a proposal, not a published change.
              </p>
              <span className="step-tag">Optimize</span>
            </div>
          </div>
          <div className="step-row">
            <span className="step-num">04</span>
            <div className="step-body">
              <h3>HOD approves, everyone&apos;s notified</h3>
              <p>
                Only an authorized approval publishes a new plan version. Affected faculty and coordinators are
                notified automatically, with a full audit trail.
              </p>
              <span className="step-tag">Publish</span>
            </div>
          </div>
        </div>
      </section>

      <section className="block" id="features">
        <div className="block-header">
          <p className="eyebrow-line">Why it&apos;s different</p>
          <h2>
            Built to <em>fix</em>, not to generate
          </h2>
          <p className="block-sub">
            Most tools build a timetable from nothing. We start from what&apos;s already assigned and change as
            little as possible.
          </p>
        </div>
        <div className="features-grid">
          <div className="feature-card">
            <div className="feature-mark" />
            <h3>Explainable, not just a number</h3>
            <p>
              Every flagged imbalance comes with a plain-language suggestion — who to move, what to move, and why it
              fixes the problem.
            </p>
          </div>
          <div className="feature-card">
            <div className="feature-mark" />
            <h3>A real optimizer underneath</h3>
            <p>Built on constraint programming, not if/else rules — it finds the minimum-disruption fix, not just any fix.</p>
          </div>
          <div className="feature-card">
            <div className="feature-mark" />
            <h3>Nothing changes without approval</h3>
            <p>Every proposal is a simulation until an HOD publishes it. The official plan is never touched silently.</p>
          </div>
        </div>
      </section>

      <section className="block cta-block" id="start">
        <p className="eyebrow-line">Get started</p>
        <h2>
          Your department&apos;s
          <br />
          <em>next balanced week</em> starts here.
        </h2>
        <div className="cta-row" style={{ justifyContent: "center", marginTop: "2rem" }}>
          <a className="btn-primary" href="/register">
            Try LoadBalance →
          </a>
          <a className="btn-ghost" href="/demo">
            Explore interactive demo →
          </a>
        </div>
      </section>
    </>
  );
}
