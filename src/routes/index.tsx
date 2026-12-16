import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { Check } from "lucide-react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Wordmark } from "@/components/Wordmark";
import { PaymentTestModeBanner } from "@/components/PaymentTestModeBanner";
import { useStripeCheckout } from "@/hooks/useStripeCheckout";
import { useAuth } from "@/lib/auth";
import { useAccessState } from "@/components/AccessBanner";
import { Button } from "@/components/ui/button";
import { homepageMembership } from "@/lib/homepage-membership";
import { KingdomExplainer } from "@/components/KingdomExplainer";
import filmMp4 from "@/assets/videos/kingdom-protocol-explainer-v9.mp4.asset.json";
import filmWebm from "@/assets/videos/kingdom-protocol-explainer-v9.webm.asset.json";
import filmPoster from "@/assets/videos/kingdom-protocol-explainer-poster-v8.png.asset.json";
import { PATH_CATEGORIES, PATH_TEMPLATES } from "@/lib/path-templates";
import { resetLibraryCategory } from "@/components/PathCategoryAccordion";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Kingdom Protocol - Accountability with a watchman" },
      { name: "description", content: "Kingdom-minded accountability. Daily check-ins, paired with a real watchman — before the silence becomes a fall." },
      { property: "og:title", content: "Start your walk with a watchman." },
      { property: "og:description", content: "Kingdom-minded accountability. Daily check-ins, paired with a real watchman — before the silence becomes a fall." },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: "Kingdom Protocol" },
      { property: "og:locale", content: "en_US" },
      { property: "og:image", content: "https://kingdomprotocol.app/og-card.jpg?v=7" },
      { property: "og:image:secure_url", content: "https://kingdomprotocol.app/og-card.jpg?v=7" },
      { property: "og:image:type", content: "image/jpeg" },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { property: "og:image:alt", content: "Kingdom Protocol — accountability with a watchman." },
      { property: "og:url", content: "https://kingdomprotocol.app/" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "Kingdom Protocol - Accountability with a watchman" },
      { name: "twitter:description", content: "Kingdom-minded accountability. Daily check-ins, paired with a real watchman — before the silence becomes a fall." },
      { name: "twitter:image", content: "https://kingdomprotocol.app/og-card.jpg?v=7" },
      { name: "twitter:image:alt", content: "Kingdom Protocol — accountability with a watchman." },
    ],
    links: [{ rel: "canonical", href: "https://kingdomprotocol.app/" }],

  }),
  component: Landing,
});

function useCaptureReferral() {
  if (typeof window === "undefined") return;
  try {
    const params = new URLSearchParams(window.location.search);
    const ref = params.get("ref");
    if (ref) window.localStorage.setItem("kp_ref", ref.toLowerCase());
  } catch {}
}

const GOLD = "#c9a84c";



function AuthLink({ className, style, signedOutLabel = "Sign in", signup = false }: { className?: string; style?: React.CSSProperties; signedOutLabel?: string; signup?: boolean }) {
  const { user, loading } = useAuth();
  const signedIn = !loading && !!user;
  if (!signedIn) {
    return (
      <Link to="/login" search={signup ? { mode: "signup" } : {}} className={className} style={style}>
        {signedOutLabel}
      </Link>
    );
  }
  return (
    <Link to="/dashboard" className={className} style={style}>
      {signedIn ? "Dashboard" : signedOutLabel}
    </Link>
  );
}

function Header() {
  return (
    <header className="relative z-20 flex items-center justify-between px-5 sm:px-8 py-4 border-b border-[#2a2418]">
      <Wordmark />
      <AuthLink className="text-sm text-[#c9a84c] font-semibold hover:opacity-80" />
    </header>
  );
}

function Hero() {
  const { data: access } = useAccessState();
  const membership = homepageMembership(access);
  return (
    <section className="relative px-5 sm:px-8 pt-10 sm:pt-14 pb-16 overflow-hidden">
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[1100px] h-[700px] pointer-events-none -z-0"
        style={{ background: "radial-gradient(ellipse at center top, rgba(201,168,76,0.22) 0%, rgba(201,168,76,0.06) 45%, transparent 72%)" }} />
      <div className="relative z-10 max-w-6xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-10 md:gap-12 items-start">
        <div className="min-w-0">
          <p className="text-[0.7rem] tracking-[0.28em] uppercase text-[#c2af80] mb-4">For the kingdom-minded · Accountability with a watchman</p>
          <h1 className="text-3xl md:text-4xl lg:text-5xl font-extrabold leading-[1.05] tracking-tight text-white">
            Iron sharpens iron.<br />
            <span style={{ color: GOLD }}>Silence dulls both.</span>
          </h1>
          <p className="mt-5 text-[#d6d0c4] text-base sm:text-lg leading-relaxed max-w-md">
            For the believer who refuses to walk alone. Daily check-ins, partnered with a watchman in agreement with you — before the silence becomes a fall.
          </p>
          {membership && <p role="status" className="mt-5 flex items-center gap-2 text-sm font-semibold text-primary"><Check size={16} aria-hidden="true" />{membership === "lifetime" ? "Lifetime member · You're set for life." : "Monthly Walk · Your plan is active."}</p>}
          <div className="mt-8 flex gap-2">
            <AuthLink
              signup
              signedOutLabel="Start free"
              className="kp-press inline-block px-6 py-3.5 rounded-xl bg-[#c9a84c] text-black font-bold text-[0.95rem]"
              style={{ boxShadow: "0 0 28px rgba(201,168,76,0.3)" }}
            />
            <Link to="/demo" preload="viewport" className="kp-press inline-block px-6 py-3.5 rounded-xl border border-[#c9a84c]/40 text-[#c9a84c] font-semibold text-[0.95rem]">
              How it works
            </Link>
          </div>
        </div>
        <div className="min-w-0">
          <HeroMock />
        </div>

      </div>
    </section>
  );
}

function HeroMock() {
  return (
    <div className="relative">
      <div className="absolute inset-0 -m-4 rounded-3xl" style={{ background: "radial-gradient(ellipse at center, rgba(201,168,76,0.18), transparent 70%)" }} />
      <div className="relative rounded-2xl border border-[#2a2518] bg-[#100d05] p-5 shadow-2xl">
        <div className="flex items-center justify-between mb-4">
          <span className="text-[0.65rem] uppercase tracking-[0.18em] text-[#c2af80]">Today · 9:00 PM</span>
          <span className="text-[0.65rem] uppercase tracking-[0.18em] text-[#c9a84c]">Check-in open</span>
        </div>
        <div className="space-y-3">
          <MockRow title="Meditate on Scripture" status="held" />
          <MockRow title="Pray three times a day" status="held" />
          <MockRow title="Fast — no fried foods" status="silent" />
        </div>
        <div className="mt-5 pt-4 border-t border-[#1f1b12] flex items-center justify-between">
          <span className="text-xs text-[#b8b0a4]">1 silent path</span>
          <span className="text-xs font-semibold" style={{ color: GOLD }}>Nudge tonight · Watchman after 2 days</span>
        </div>
      </div>
    </div>
  );
}

function MockRow({ title, status }: { title: string; status: "held" | "silent" }) {
  const dot = status === "held" ? "#4ade80" : "#c9a84c";
  const label = status === "held" ? "Held" : "Silent";
  return (
    <div className="flex items-center justify-between gap-2 py-2.5 px-3 rounded-lg bg-[#0a0800] border border-[#1a1610]">
      <div className="flex items-center gap-3 min-w-0">
        <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: dot, boxShadow: `0 0 8px ${dot}` }} />
        <span className="text-sm text-white truncate">{title}</span>
      </div>
      <span className="text-[0.65rem] uppercase tracking-wider whitespace-nowrap flex-shrink-0" style={{ color: dot }}>{label}</span>
    </div>
  );
}

function ProblemTension() {
  return (
    <section className="px-5 sm:px-8 py-14 border-t border-[#2a2418]">
      <div className="max-w-3xl mx-auto text-center">
        <p className="text-[0.7rem] tracking-[0.28em] uppercase text-[#c2af80] mb-6">The Problem</p>
        <h2 className="text-3xl sm:text-4xl font-bold leading-tight text-white mb-6">
          The <em className="not-italic" style={{ color: GOLD }}>quiet</em> break.
        </h2>
        <p className="text-[#d6d0c4] text-lg leading-relaxed mb-6 text-center">
          Monday you were certain. Tuesday you were tired. By Thursday you're lying to a notification, and the streak you built is a number you stopped looking at. The app meant to help you wanted eleven taps and a mood emoji. You gave it neither. The thing you swore off on Sunday is already in your hand. You fell in the dark. Nobody knows. That's the worst part.
        </p>
        <p className="text-white text-lg sm:text-xl font-medium leading-relaxed mb-10">
          What you actually need is small, quiet, and human. One honest tap when the day is done. One person who notices the silence and reaches out to you.
        </p>
        <div className="rounded-2xl border border-[#c9a84c]/25 bg-[#0f0c05] p-8 sm:p-10">
          <p className="text-[#c9a84c] italic text-lg sm:text-xl leading-relaxed">
            "Two are better than one; because they have a good reward for their labour. For if they fall, the one will lift up his fellow: but woe to him that is alone when he falleth; for he hath not another to help him up."
          </p>
          <p className="mt-5 text-white text-[0.7rem] tracking-[0.18em] uppercase">Ecclesiastes 4:9–10 · KJV</p>
        </div>
      </div>
    </section>
  );
}

function SilenceRule() {
  return (
    <section className="px-5 sm:px-8 py-14 border-t border-[#2a2418]">
      <div className="max-w-5xl mx-auto">
        <div className="text-center mb-10">
          <p className="text-[0.7rem] tracking-[0.28em] uppercase text-[#c2af80] mb-4">The Mechanic</p>
          <p className="text-[#d6d0c4] text-[0.95rem] sm:text-base leading-relaxed max-w-2xl mx-auto mb-5">
            <span className="italic" style={{ color: GOLD }}>Protocol:</span> an established procedure for how something is done, held constant regardless of circumstance. That constancy is the whole idea here. The Silence Rule below is the procedure — three thresholds, the same every night. Kingdom Protocol takes its name from this. Kingdom, because it's never behavior for its own sake — it's staying fit for the kingdom you already say you belong to.
          </p>
          <h2 className="text-3xl sm:text-5xl font-bold tracking-tight text-[#f3e6c4] mb-4">The Silence Rule</h2>
          <p className="text-[#d6d0c4] text-lg max-w-2xl mx-auto">Three thresholds. The quieter you get, the louder it becomes — until a watchman shows up.</p>
        </div>
        <div className="grid grid-cols-3 gap-2 sm:gap-5">
          <Threshold n="01" title="Miss one" body="A private nudge. Your watchman isn't alerted yet, and the day is counted as Silent, not as a breach." tone="muted" />
          <Threshold n="02" title="Silence or breach" body="After two full days of silence — or a reported breach — your watchman is pinged. A real human, chosen by you, knows you've gone quiet, or that you fell." tone="warn" />
          <Threshold n="03" title="Watchman responds" body="They reach out — a call, a text, a verse, a meet-up. The loop closes with a watchman, not a banner." tone="alert" />
        </div>

        <div className="mt-10 kp-card-glow p-8 sm:p-12 text-center">
          <p className="italic text-lg sm:text-xl leading-relaxed max-w-2xl mx-auto" style={{ color: "#e0c070" }}>
            "I have set watchmen upon thy walls, O Jerusalem, which shall never hold their peace day nor night… keep not silence."
          </p>
          <p className="mt-5 text-[#f3e6c4] text-[0.7rem] tracking-[0.18em] uppercase">Isaiah 62:6 · KJV</p>
        </div>
      </div>
    </section>
  );
}


function LibraryPreview() {
  const total = PATH_TEMPLATES.length;
  return (
    <section className="px-5 sm:px-8 py-14 border-t border-[#2a2418]">
      <div className="max-w-5xl mx-auto">
        <div className="text-center mb-10">
          <p className="text-[0.7rem] tracking-[0.28em] uppercase text-[#c2af80] mb-4">The Path Library</p>
          <h2 className="text-3xl sm:text-5xl font-bold tracking-tight text-[#f3e6c4] mb-4">{total} Paths. Each with its Scripture.</h2>
          <p className="text-[#d6d0c4] text-lg max-w-2xl mx-auto">See what's covered before you sign up. Pick from the library or write your own.</p>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-4">
          {PATH_CATEGORIES.map((cat) => {
            const items = PATH_TEMPLATES.filter((t) => t.category === cat);
            return (
              <div key={cat} className="kp-card p-3 sm:p-5 flex flex-col">
                <div className="flex items-baseline justify-between gap-2 mb-2.5">
                  <h3 className="text-sm sm:text-base font-semibold" style={{ color: GOLD }}>{cat}</h3>
                  <span className="text-[0.6rem] sm:text-[0.65rem] uppercase tracking-wider text-[#a8957a] whitespace-nowrap">{items.length} Paths</span>
                </div>
                <ul className="space-y-1.5">
                  {items.slice(0, 3).map((t) => (
                    <li key={t.id} className="flex items-start gap-2 text-[0.72rem] sm:text-sm text-[#e6e2dc] leading-snug">
                      <span aria-hidden className="mt-[0.4em] w-1.5 h-1.5 rounded-full shrink-0" style={{ background: t.lane_type === "avoid" ? "#f0957a" : "#6ee7a0" }} />
                      <span>{t.title.split(" \u2014 ")[0]}</span>
                    </li>
                  ))}
                </ul>
                {items.length > 3 && <p className="mt-2 text-[0.65rem] sm:text-xs text-[#a8957a]">+{items.length - 3} more</p>}
              </div>
            );
          })}
        </div>
        <div className="mt-5 flex items-center justify-center gap-4 text-[0.7rem] text-[#b8b0a4]">
          <span className="inline-flex items-center gap-1.5"><span aria-hidden className="w-1.5 h-1.5 rounded-full" style={{ background: "#6ee7a0" }} />Pursue</span>
          <span className="inline-flex items-center gap-1.5"><span aria-hidden className="w-1.5 h-1.5 rounded-full" style={{ background: "#f0957a" }} />Flee</span>
        </div>
        <div className="mt-8 text-center">
          <Link to="/paths/library" preload="viewport" onClick={resetLibraryCategory} className="kp-press inline-block px-6 py-3.5 rounded-xl border border-[#c9a84c]/60 text-[#c9a84c] font-semibold text-[0.95rem] hover:bg-[#171309]">
            Browse all {total} Paths with Scripture →
          </Link>
        </div>
      </div>
    </section>
  );
}

function Threshold({ n, title, body, tone }: { n: string; title: string; body: string; tone: "muted" | "warn" | "alert" }) {
  const color = tone === "muted" ? "#a8957a" : tone === "warn" ? "#e5af38" : "#f08a50";
  return (
    <div className="h-full kp-card px-4 pt-10 pb-4 sm:px-6 sm:pt-14 sm:pb-6 relative overflow-hidden flex flex-col items-center text-center">
      <span className="absolute top-0 left-0 right-0 h-[2px]" style={{ background: `linear-gradient(90deg, transparent, ${color}, transparent)` }} />
      <span className="absolute top-2 right-3 text-2xl sm:text-5xl font-extrabold opacity-60" style={{ color, textShadow: `0 0 18px ${color}55` }}>{n}</span>
      <h3 className="text-sm sm:text-xl font-bold text-[#f3e6c4] mb-1.5 sm:mb-2 leading-tight">{title}</h3>
      <p className="text-xs sm:text-sm text-[#d6d0c4] leading-relaxed">{body}</p>
    </div>
  );
}


function CheckoutCTA({
  priceId,
  loggedOutLabel,
  loggedInLabel,
  className,
  style,
}: {
  priceId: string;
  loggedOutLabel: string;
  loggedInLabel: string;
  className?: string;
  style?: React.CSSProperties;
}) {
  const { user, loading } = useAuth();
  const { openCheckout, closeCheckout, isOpen, checkoutElement } = useStripeCheckout();
  const { data: access, isFetching: accessFetching } = useAccessState();
  const trialActive = !!access?.trialActive;
  const membership = homepageMembership(access);
  className = `kp-press ${className ?? ""}`;

  if (loading || (user && !access)) {
    return <Button disabled variant="ghost" className={className} style={style}>Checking membership…</Button>;
  }
  if (!user) {
    return (
      <Link to="/login" search={{ mode: "signup" }} className={className} style={style}>
        {loggedOutLabel}
      </Link>
    );
  }
  if (membership === "lifetime" || (membership === "monthly" && priceId === "kp_premium_monthly")) {
    return <Button asChild variant="ghost" className={className} style={style}><Link to="/dashboard">{membership === "lifetime" ? "Continue your walk" : "Your current plan"}</Link></Button>;
  }
  if (!access && accessFetching) return null;
  // Only promise "free" when the member's 30-day trial is genuinely running;
  // the server defers the first charge to the trial end in that case.
  const label = membership === "monthly" && priceId === "kp_lifetime_once"
    ? "Upgrade to Lifetime"
    : trialActive ? loggedInLabel : loggedInLabel.replace(/Start Free \(30 Days\)/, "Subscribe");
  return (
    <>
      <Button variant="ghost"
        type="button"
        onClick={() => openCheckout({
          priceId,
          customerEmail: user.email,
          userId: user.id,
          deferToTrialEnd: trialActive,
          returnUrl: `${window.location.origin}/checkout/return?session_id={CHECKOUT_SESSION_ID}`,
        })}
        className={className}
        style={style}
      >
        {label}
      </Button>
      {isOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 overflow-y-auto p-4 flex items-start justify-center">
          <div className="w-full max-w-2xl mt-8 bg-white rounded-2xl overflow-hidden">
            <div className="flex justify-end p-2">
              <button
                type="button"
                onClick={closeCheckout}
                className="text-gray-600 hover:text-black px-3 py-1 text-sm font-medium"
              >
                Close
              </button>
            </div>
            {checkoutElement}
          </div>
        </div>
      )}
    </>
  );
}

function CheckMark({ color, glow }: { color: string; glow?: boolean }) {
  return (
    <svg viewBox="0 0 20 20" className="w-4 h-4 mt-0.5 flex-shrink-0" fill="none" stroke={color} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" style={glow ? { filter: `drop-shadow(0 0 4px ${color})` } : undefined} aria-hidden>
      <path d="M4 10.5l4 4 8-9" />
    </svg>
  );
}

const monthlyFeatures = [
  "Up to 10 active Paths at once, from the full library",
  "Dedicated Watchman pairing",
  "One-tap breach call & text",
  "48-hour silence rule protection",
];

const lifetimeFeatures = [
  "Everything in Monthly Walk",
  "Lifetime access to all active Paths",
  "No recurring payments. Ever.",
  "All future platform improvements included",
];

function Pricing() {
  const { data: access } = useAccessState();
  const membership = homepageMembership(access);
  return (
    <section className="px-5 sm:px-8 py-14 border-t border-[#2a2418]">
      <div className="max-w-5xl mx-auto">
        <div className="text-center mb-12">
          <p className="text-[0.7rem] tracking-[0.28em] uppercase text-[#c2af80] mb-4">Pricing</p>
          <h2 className="text-3xl sm:text-5xl font-bold tracking-tight text-white mb-4">Count the cost.</h2>
          <p className="text-[#d6d0c4] text-lg max-w-2xl mx-auto">
            <span className="italic text-[#c9c4ba]">"For which of you, intending to build a tower, sitteth not down first, and counteth the cost?"</span> — Luke 14:28
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:gap-7 items-stretch max-w-[1120px] mx-auto pt-8">
          {/* Monthly Walk */}
          <div className="pricing-card relative flex h-full flex-col rounded-[20px] sm:rounded-[28px] border border-[#8a7035] px-3 pb-4 pt-12 sm:px-9 sm:pb-8 sm:pt-20">
            <div className="absolute left-1/2 top-2.5 sm:top-4 w-max max-w-[95%] -translate-x-1/2 rounded-full border border-[#d7b95f] bg-[#080705] px-3 py-1.5 sm:px-6 sm:py-3 text-center text-[8px] sm:text-xs font-bold tracking-[0.14em] sm:tracking-[0.2em] text-[#f1d37b] whitespace-nowrap">
              {membership === "monthly" ? "YOUR CURRENT PLAN" : membership === "lifetime" ? "INCLUDED IN LIFETIME" : "30 DAYS FREE · NO CARD"}
            </div>
            <h3 className="pricing-display text-center text-[26px] sm:text-[52px] font-medium leading-tight text-[#f3ead9]">
              Monthly Walk
            </h3>
            <div className="mx-auto mt-3 sm:mt-5 h-[2px] w-8 sm:w-12 bg-[#e4c45e]" />
            <div className="mt-3 sm:mt-5 flex items-baseline justify-center gap-1 sm:gap-2">
              <span className="pricing-display text-[44px] sm:text-[100px] leading-none text-[#f5ecda]">$7.99</span>
              <span className="pricing-display text-[15px] sm:text-[27px] text-[#bca77a]">/ month</span>
            </div>
            <p className="mt-2 sm:mt-4 min-h-[36px] sm:min-h-[48px] text-center text-[11px] sm:text-[14px] leading-relaxed text-[#d6d1c9]">
              {membership === "monthly" ? "Your monthly walk is active. Cancel anytime." : membership === "lifetime" ? "Covered by your Lifetime membership." : "No card today. Nothing is charged unless you choose a plan."}
            </p>
            <div className="mt-4 sm:mt-7 h-px w-full bg-[#6b5933]/60" />
            <div className="mt-4 sm:mt-8 flex flex-1 flex-col gap-3 sm:gap-6">
              {monthlyFeatures.map((feature) => (
                <div key={feature} className="flex items-start gap-2 sm:gap-4">
                  <div className="pricing-check flex h-5 w-5 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-full border border-[#b79542] bg-[#171309]">
                    <Check size={12} strokeWidth={3} className="text-[#f2d16c] sm:hidden" />
                    <Check size={18} strokeWidth={3} className="text-[#f2d16c] hidden sm:block" />
                  </div>
                  <span className="pt-0.5 sm:pt-1 text-[11px] sm:text-[15px] leading-relaxed text-[#e6e2dc]">
                    {feature}
                  </span>
                </div>
              ))}
            </div>
            <CheckoutCTA
              priceId="kp_premium_monthly"
              loggedOutLabel="Start Free (30 Days)"
              loggedInLabel="Start Free (30 Days)"
              className="mt-6 sm:mt-12 flex min-h-[52px] sm:min-h-[70px] w-full items-center justify-center gap-2 sm:gap-4 rounded-[12px] sm:rounded-[15px] border border-[#e4c45e] bg-[#080705] px-2 sm:px-4 text-[12px] sm:text-[16px] font-semibold text-[#f1d16e] transition-all duration-200 hover:bg-[#171309] hover:shadow-[0_0_22px_rgba(197,168,92,0.18)]"
            />
          </div>

          {/* Lifetime Walk */}
          <div className="pricing-card pricing-lifetime-glow relative flex h-full flex-col rounded-[20px] sm:rounded-[28px] border-[1.5px] border-[#f0d579] px-3 pb-4 pt-12 sm:px-9 sm:pb-8 sm:pt-20">
            <div className="pricing-gold-button absolute left-1/2 top-2.5 sm:top-4 w-max max-w-[95%] -translate-x-1/2 rounded-full px-3 py-1.5 sm:px-6 sm:py-3 text-center text-[8px] sm:text-xs font-bold tracking-[0.14em] sm:tracking-[0.2em] text-[#100d05] shadow-[0_5px_25px_rgba(218,175,65,0.2)] whitespace-nowrap">
              {membership === "lifetime" ? "YOUR CURRENT PLAN" : "BEST VALUE · ONE TIME"}
            </div>
            <h3 className="pricing-display text-center text-[26px] sm:text-[52px] font-medium leading-tight text-[#f3ead9]">
              Lifetime Walk
            </h3>
            <div className="mx-auto mt-3 sm:mt-5 h-[2px] w-8 sm:w-12 bg-[#e4c45e]" />
            <div className="mt-3 sm:mt-5 flex items-baseline justify-center gap-1 sm:gap-2">
              <span className="pricing-display text-[44px] sm:text-[100px] leading-none text-[#f5ecda]">$99</span>
              <span className="pricing-display text-[15px] sm:text-[27px] text-[#bca77a]">once</span>
            </div>
            <p className="mt-2 sm:mt-4 min-h-[36px] sm:min-h-[48px] text-center text-[11px] sm:text-[14px] leading-relaxed text-[#d6d1c9]">
              {membership === "lifetime" ? "You're set for life. Nothing more to pay." : "Pay once. Walk forever."}
            </p>
            <div className="mt-4 sm:mt-7 h-px w-full bg-[#6b5933]/60" />
            <div className="mt-4 sm:mt-8 flex flex-1 flex-col gap-3 sm:gap-6">
              {lifetimeFeatures.map((feature) => (
                <div key={feature} className="flex items-start gap-2 sm:gap-4">
                  <div className="pricing-check flex h-5 w-5 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-full border border-[#b79542] bg-[#171309]">
                    <Check size={12} strokeWidth={3} className="text-[#f2d16c] sm:hidden" />
                    <Check size={18} strokeWidth={3} className="text-[#f2d16c] hidden sm:block" />
                  </div>
                  <span className="pt-0.5 sm:pt-1 text-[11px] sm:text-[15px] leading-relaxed text-[#e6e2dc]">
                    {feature}
                  </span>
                </div>
              ))}
            </div>
            <CheckoutCTA
              priceId="kp_lifetime_once"
              loggedOutLabel="Claim Lifetime Walk"
              loggedInLabel="Claim Lifetime Walk"
              className="pricing-gold-button mt-6 sm:mt-12 flex min-h-[52px] sm:min-h-[70px] w-full items-center justify-center gap-2 sm:gap-4 rounded-[12px] sm:rounded-[15px] px-2 sm:px-4 text-[12px] sm:text-[16px] font-bold text-[#100d05] shadow-[0_0_25px_rgba(197,168,92,0.2)] transition-all duration-200 hover:brightness-110 hover:shadow-[0_0_35px_rgba(197,168,92,0.35)]"
            />
          </div>
        </div>



        <p className="mt-8 text-center text-xs text-[#c2af80] tracking-wider">Watchmen are always free. They walk with you, not with a bill.</p>
      </div>
    </section>
  );
}


function WhoThisIsFor() {
  const forItems = [
    "has stopped pretending the silence is harmless",
    "wants a brother or sister on the wall, not a dashboard",
    "is ready to be seen on the days they'd rather hide",
    "believes confession in the light beats covering in the dark",
  ];
  const notForItems = [
    "wants a habit tracker without agreement",
    "is looking for anonymity over accountability",
    "expects software to do the work of a watchman",
    "is not ready to let another believer see the misses",
    "would rather perish in private than be saved in public",
  ];
  return (
    <section className="px-5 sm:px-8 py-14 border-t border-[#2a2418]">
      <div className="max-w-5xl mx-auto">
        <div className="text-center mb-10">
          <p className="text-[0.7rem] tracking-[0.28em] uppercase text-[#c2af80] mb-4">Discernment</p>
          <h2 className="text-3xl sm:text-5xl font-bold tracking-tight text-white mb-4">Whom this is for.</h2>
          <p className="text-[#d6d0c4] text-lg max-w-2xl mx-auto">"Be ye not unequally yoked." Choose honestly before you build.</p>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:gap-5">
          <div className="rounded-xl sm:rounded-2xl border border-[#c9a84c]/40 bg-[#100d05] p-3 sm:p-7">
            <p className="text-center text-[0.55rem] sm:text-[0.65rem] tracking-[0.18em] sm:tracking-[0.2em] uppercase font-semibold mb-3 sm:mb-4" style={{ color: GOLD }}>For the one who…</p>
            <ul className="space-y-2 sm:space-y-3">
              {forItems.map((t) => (
                <li key={t} className="flex items-start gap-1.5 sm:gap-3 text-[0.72rem] sm:text-sm text-[#c9c4ba] leading-relaxed">
                  <span className="mt-0.5 sm:mt-1 text-sm sm:text-base font-bold flex-shrink-0" style={{ color: GOLD }}>✓</span>
                  <span>{t}</span>
                </li>
              ))}
            </ul>
          </div>
          <div
            className="rounded-xl sm:rounded-2xl border-2 p-3 sm:p-7"
            style={{ borderColor: "rgba(220,38,38,0.55)", background: "#1a0707" }}
          >
            <p className="text-center text-[0.55rem] sm:text-[0.65rem] tracking-[0.18em] sm:tracking-[0.2em] uppercase font-bold mb-3 sm:mb-4" style={{ color: "#f87171" }}>Not for the one who…</p>
            <ul className="space-y-2 sm:space-y-3">
              {notForItems.map((t) => (
                <li key={t} className="flex items-start gap-1.5 sm:gap-3 text-[0.72rem] sm:text-sm leading-relaxed" style={{ color: "#fca5a5" }}>
                  <span className="mt-0.5 sm:mt-1 text-sm sm:text-base font-bold flex-shrink-0" style={{ color: "#ef4444" }}>✕</span>
                  <span>{t}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}

type Verse = { text: string; ref: string };
type FaqItem = {
  q: string;
  a?: string;
  intro?: string;
  verses?: Verse[];
  closing?: string;
};

function VerseBlock({ verses }: { verses: Verse[] }) {
  return (
    <div className="space-y-4 my-4">
      {verses.map((v, i) => (
        <blockquote
          key={i}
          className="border-l-2 pl-4 py-1"
          style={{ borderColor: "rgba(201,168,76,0.45)" }}
        >
          <p
            className="italic text-[0.95rem] sm:text-base leading-relaxed"
            style={{ fontFamily: "Georgia, 'Times New Roman', serif", color: "#c9a84c" }}
          >
            “{v.text}”
          </p>
          <p className="mt-2 text-[0.65rem] tracking-[0.18em] uppercase font-medium text-white/80">
            {v.ref}
          </p>
        </blockquote>
      ))}
    </div>
  );
}

function FAQ() {
  const items: FaqItem[] = [
    {
      q: "What if I hesitate to ask someone to watch me?",
      a: "Hesitation is the flesh defending its exit door. You are not asking someone to judge you or manage your life; you are asking them to bear witness. Choose someone you trust and tell them what you want to be held accountable to. They can decide whether to stand watch. There is no daily homework: they see your Path and are alerted to a declared breach or two silent days. If asking feels heavy, remember: secrecy has never healed what it hid.",
    },
    {
      q: "How do I accept a Watchman link?",
      a: "Tap it and accept on the page that opens \u2014 in your browser or in the app, either works. Then open Kingdom Protocol from your Home Screen with the same email. The Path is waiting in The Watch.",
    },
    {
      q: "How many Paths can a Watchman cover?",
      a: "Up to two active Paths for each person. There is no total limit across different people — each Watchman chooses how much to take on. Each Path can have up to two Watchmen.",
    },
    {
      q: "What is a Sabbath day?",
      a: "An optional rest day on Pursue Paths. The day counts as kept, and your watchman gets a quiet Sabbath notice. Flee Paths have no Sabbath \u2014 every day counts.",
    },
    {
      q: "What does \"Protocol\" mean?",
      a: "An established procedure for how something is done, held constant regardless of circumstance. That constancy is the whole idea here \u2014 the Silence Rule is that procedure: three thresholds, the same every night, whether you're strong or not. Kingdom Protocol takes its name from this.",
    },
    {
      q: "Are you saying I don't belong to the kingdom if I don't use this?",
      a: "No. That was never this app's to decide, and it isn't Kingdom Protocol's job to draw that line. Most of what's in the habit library comes straight from scripture, verse attached \u2014 they're not things we invented, they're things already named as what someone who belongs to the kingdom does. This is just a tool for actually living that way, alongside people who hold the same belief. It doesn't grant belonging. It just helps you behave like someone who already has it.",
    },
    {
      q: "Is this confession?",
      a: "No. Confession belongs to the Lord and, when fitting, to the church. This is a watchman \u2014 a watchman who sees the silence early enough to call you back before the breach.",
    },
    {
      q: "Who sees my misses?",
      intro:
        "Only the watchman you chose. Not the public. Not a feed. Not us beyond what the system requires to deliver the ping.",
      verses: [
        {
          text: "Confess your faults one to another, and pray one for another, that ye may be healed.",
          ref: "James 5:16",
        },
      ],
    },
    {
      q: "What stops me from lying?",
      intro:
        "Nothing in the software \u2014 and that's the point. This is an agreement, not a behavior tracker. If you lie to your watchman, you've only widened the gap between you and the Lord. The system pings a real person who knows you. Lies surface \u2014 in tone, in patterns, in the silence between check-ins.",
      verses: [
        {
          text: "For there is nothing covered, that shall not be revealed; neither hid, that shall not be known.",
          ref: "Luke 12:2",
        },
      ],
      closing: "If you came here to game it, this isn't your tool yet. Come ready to be seen.",
    },
    {
      q: "Is this for women?",
      a: "Yes. The protocol is the same. Choose a watchman of the same conviction; the system does not assume a gender.",
    },
    {
      q: "Is it really free?",
      a: "Free for 30 days when you sign up \u2014 no card. After that it's $7.99/month or $99 once for lifetime. Watchmen never pay.",
    },
    {
      q: "Why pay at all?",
      intro:
        "Because by day thirty you've built something worth keeping: a daily rhythm of honesty, Paths you walk with intention, and Watchmen standing on the wall. The subscription keeps it standing \u2014 the check-ins, the history, and the alerts that reach your watchman after a breach or two silent days. No ads. You're not buying accountability; you're keeping the wall up.",
      verses: [
        {
          text: "For the scripture saith\u2026 The labourer is worthy of his reward.",
          ref: "1 Timothy 5:18",
        },
      ],
    },
    {
      q: "What does it cost watchmen?",
      intro: "Nothing. Watchmen are never charged. Only those walking the paths pay.",
      verses: [
        {
          text: "Freely ye have received, freely give.",
          ref: "Matthew 10:8",
        },
      ],
    },
    {
      q: "What inspired you to build this?",
      a: "Every accountability and habit app I tried worked for a week, then the alerts became wallpaper. A phone can't convict you \u2014 it can only buzz. After enough cycles of installing, ignoring, and uninstalling, I stopped pretending software was the answer. Real accountability is another believer walking with you \u2014 one who notices the silence and shows up. So I built the thing the apps couldn't be: a watchman, not a notification. Nowhere left to hide, and that's the mercy of it.",
    },
    {
      q: "What does the Word say about lying and being watched?",
      intro: "Plainly:",
      verses: [
        {
          text: "Lying lips are abomination to the LORD: but they that deal truly are his delight.",
          ref: "Proverbs 12:22",
        },
        {
          text: "But I say unto you, That every idle word that men shall speak, they shall give account thereof in the day of judgment.",
          ref: "Matthew 12:36",
        },
        {
          text: "The LORD is in his holy temple, the LORD's throne is in heaven: his eyes behold, his eyelids try, the children of men.",
          ref: "Psalm 11:4",
        },
        {
          text: "The eyes of the LORD are in every place, beholding the evil and the good.",
          ref: "Proverbs 15:3",
        },
        {
          text: "Neither is there any creature that is not manifest in his sight: but all things are naked and opened unto the eyes of him with whom we have to do.",
          ref: "Hebrews 4:13",
        },
        {
          text: "Can any hide himself in secret places that I shall not see him? saith the LORD. Do not I fill heaven and earth? saith the LORD.",
          ref: "Jeremiah 23:24",
        },
      ],
      closing:
        "What's done in the dark comes to the light. Better to be seen by a watchman now than exposed at the throne later.",
    },
    {
      q: "I don't want to use this anymore. What does that mean?",
      intro: "It means exactly what it sounds like \u2014 you're choosing to go back to walking without someone watching. That's worth being honest with yourself about, not something to slide past quietly. Ending an agreement isn't a sin; there's no verse condemning you for it. But you started this because silence alone hadn't been enough, and leaving doesn't undo that. It just removes the one thing built to catch it. Talk to your watchman before you go \u2014 not because the app requires it, but because they're the one person who's actually been watching, and they deserve the same honesty they've been giving you.",
      verses: [
        {
          text: "Two are better than one; because they have a good reward for their labour. For if they fall, the one will lift up his fellow: but woe to him that is alone when he falleth; for he hath not another to help him up.",
          ref: "Ecclesiastes 4:9\u201310 \u00b7 KJV",
        },
      ],
      closing: "To stop paying, cancel anytime in Settings \u2192 Billing.",
    },
  ];

  return (
    <section className="px-5 sm:px-8 py-12 border-t border-[#2a2418]">
      <div className="max-w-3xl mx-auto">
        <div className="text-center mb-8">
          <p className="text-[0.65rem] tracking-[0.28em] uppercase text-[#c2af80] mb-3">Plain answers</p>
          <h2 className="text-xl sm:text-3xl font-semibold tracking-tight text-white mb-2">Questions, answered plainly.</h2>
        </div>
        <Accordion type="single" collapsible className="space-y-2">
          {items.map((it, i) => (
            <AccordionItem
              key={it.q}
              value={`item-${i}`}
              className="rounded-lg border border-[#1f1b12] bg-[#0a0800] px-4 data-[state=open]:border-[#c9a84c]/40"
            >
              <AccordionTrigger className="text-left text-sm sm:text-[0.95rem] font-medium text-white hover:no-underline hover:text-[#c9a84c] data-[state=open]:text-[#c9a84c] [&>svg]:text-[#c9a84c]">
                {it.q}
              </AccordionTrigger>
              <AccordionContent className="text-[#d6d0c4] text-sm sm:text-base leading-relaxed pb-4">
                {it.a ? (
                  <p>{it.a}</p>
                ) : (
                  <>
                    {it.intro && <p>{it.intro}</p>}
                    {it.verses && <VerseBlock verses={it.verses} />}
                    {it.closing && <p className="mt-2">{it.closing}</p>}
                  </>
                )}
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </div>
    </section>
  );
}

function ClosingCall() {
  return (
    <section className="px-5 sm:px-8 py-14 border-t border-[#2a2418]">
      <div className="max-w-3xl mx-auto text-center">
        <p className="text-[0.7rem] tracking-[0.28em] uppercase text-[#c2af80] mb-4">The call</p>
        <h2 className="text-3xl sm:text-5xl font-bold tracking-tight text-white mb-8">Bear ye one another's burdens.</h2>
        <div className="rounded-2xl border border-[#c9a84c]/25 bg-[#0f0c05] p-8 sm:p-10 text-center">
          <p className="text-[#c9a84c] italic text-lg sm:text-xl leading-relaxed">
            "Brethren, if a man be overtaken in a fault, ye which are spiritual, restore such an one in the spirit of meekness; considering thyself, lest thou also be tempted. Bear ye one another's burdens, and so fulfil the law of Christ."
          </p>
          <p className="mt-5 text-white text-[0.7rem] tracking-[0.18em] uppercase">Galatians 6:1–2 · KJV</p>
        </div>
        <div className="mt-8 text-[#d6d0c4] text-base sm:text-lg leading-relaxed space-y-3 max-w-2xl mx-auto text-left sm:text-center">
          <p>Silence is where the enemy works. Light is where the brethren stand.</p>
          <p>If the silence has been louder than your prayer, step into the light — take a watchman, be one.</p>
          <p className="italic text-[#c9a84c] text-base">
            "Confess your faults one to another, and pray one for another, that ye may be healed." — James 5:16
          </p>
        </div>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <AuthLink signup signedOutLabel="Start free" className="kp-press inline-block px-6 py-3.5 rounded-xl bg-[#c9a84c] text-black font-bold text-[0.95rem]" style={{ boxShadow: "0 0 28px rgba(201,168,76,0.3)" }} />
          <Link to="/demo" preload="viewport" className="kp-press inline-block px-6 py-3.5 rounded-xl border border-[#c9a84c]/40 text-[#c9a84c] font-semibold text-[0.95rem]">
            How it works
          </Link>
        </div>
      </div>
    </section>
  );
}


function Footer() {
  return (
    <footer className="px-5 sm:px-8 py-14 border-t border-[#2a2418] mt-4">
      <div className="max-w-5xl mx-auto flex flex-col items-center">
        <img
          src="/kingdom-protocol-logo.png"
          alt="Kingdom Protocol"
          className="h-32 sm:h-40 w-auto"
          style={{ filter: "drop-shadow(0 0 24px rgba(201,168,76,0.45))" }}
        />

        <div className="mt-6 flex flex-col sm:flex-row items-center gap-3 sm:gap-5">
          <Wordmark asLink={false} />
          <span className="hidden sm:block w-px h-6 bg-[#c9a84c]/55" />
          <p className="text-base italic text-[#f0e8d8]" style={{ fontFamily: "'Cormorant Garamond', Georgia, serif", textShadow: "0 0 22px rgba(201,168,76,0.25)" }}>
            Accountability with a watchman.
          </p>
        </div>

        <div className="mt-8 w-full h-px" style={{ background: "linear-gradient(to right, transparent, rgba(201,168,76,0.45), transparent)" }} />

        <div className="mt-8 w-full grid grid-cols-1 sm:grid-cols-2 gap-8 items-start">
          <div className="flex flex-col items-center sm:items-start gap-3">
            <AuthLink className="text-sm text-[#c9a84c] font-semibold tracking-wide hover:opacity-80" />
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-4 gap-y-2 text-xs text-[#b0a89c]">
              <Link to="/terms" className="hover:text-[#c9a84c]">Terms</Link>
              <span className="text-[#3a342a]">·</span>
              <Link to="/privacy" className="hover:text-[#c9a84c]">Privacy</Link>
              <span className="text-[#3a342a]">·</span>
              <Link to="/refund" className="hover:text-[#c9a84c]">Refund Policy</Link>
            </div>
          </div>

          <div className="text-center sm:text-right">
            <p className="text-base italic leading-relaxed text-[#e8dec6] max-w-sm ml-auto" style={{ fontFamily: "'Cormorant Garamond', Georgia, serif", textShadow: "0 0 18px rgba(201,168,76,0.18)" }}>
              "So thou, O son of man, I have set thee a watchman unto the house of Israel; therefore thou shalt hear the word at my mouth, and warn them from me."
            </p>
            <p className="mt-2 text-[0.7rem] tracking-[0.22em] uppercase" style={{ color: GOLD }}>Ezekiel 33:7 · KJV</p>
          </div>
        </div>

        <p className="mt-10 text-xs text-[#9e968a] tracking-wider text-center">Dijital System · 02</p>
      </div>
    </footer>
  );
}


function useSignedInRedirect() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  useEffect(() => {
    if (loading || !user) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("view") === "landing") return;
    void navigate({ to: "/dashboard", replace: true });
  }, [user, loading, navigate]);
}

/** Light tick on any homepage tap target (Android; iPhone relies on the visual press). */
function tapHaptic(e: React.PointerEvent) {
  if (e.pointerType !== "touch") return;
  if (!(e.target as HTMLElement).closest("a, button, [role='button']")) return;
  try { navigator.vibrate?.(10); } catch { /* unsupported */ }
}

function Landing() {
  if (typeof window !== "undefined") useCaptureReferral();
  useSignedInRedirect();
  return (
    <main className="kp-home min-h-[100dvh]" style={{ background: "#0a0800" }} onPointerDown={tapHaptic}>
      <PaymentTestModeBanner />
      <Header />
      <Hero />
      <KingdomExplainer mp4={filmMp4.url} webm={filmWebm.url} poster={filmPoster.url} />
      <ProblemTension />
      <SilenceRule />
      <LibraryPreview />
      <WhoThisIsFor />
      <Pricing />
      <FAQ />
      <ClosingCall />
      <Footer />
    </main>
  );
}

