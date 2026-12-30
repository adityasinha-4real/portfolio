"use client";

import { useEffect, useRef, useState, FormEvent } from "react";
import { motion, MotionConfig, useReducedMotion } from "framer-motion";
import { CONTACT, IDENTITY } from "@/constants/data";
import { foldToBird } from "@/components/contact/foldToBird";
import { MagneticButton } from "@/components/ui/MagneticButton";
import { Reveal, RevealText } from "@/components/ui/Reveal";
import { ArrowUpRight, Github, Linkedin, MapPin, Send, Twitter, type LucideIcon } from "lucide-react";

export function Contact() {
  return (
    <section id="contact" className="relative z-10">
      <div className="px-8 py-40">
        <div className="relative mx-auto max-w-[1600px]">
          {/* Decorative doodle arrow — headline to social icons */}
          <DoodleArrow
            d="M8 90 C 22 78, 6 58, 24 48 C 40 40, 30 22, 50 16 C 64 11, 68 20, 88 8"
            head="M74 5 L88 8 L82 22"
            className="pointer-events-none absolute right-[7%] top-[9%] hidden h-48 w-48 text-bone/30 lg:block"
          />

          <div className="flex items-start justify-between gap-6">
            <Reveal className="font-mono text-micro uppercase text-bone/60">
              {CONTACT.eyebrow}
            </Reveal>

            <Reveal delay={0.1}>
              <div className="flex items-center gap-4">
                <ChannelIcon icon={Github} href={IDENTITY.github} label="GitHub" index={0} />
                <ChannelIcon icon={Linkedin} href={IDENTITY.linkedin} label="LinkedIn" index={1} />
                <ChannelIcon icon={Twitter} href={IDENTITY.twitter} label="Twitter" index={2} />
              </div>
            </Reveal>
          </div>

          <h2 className="mt-8 max-w-none font-display font-light leading-[0.85]">
            {CONTACT.headline.map((line, i) => (
              <span key={i} className="block text-[clamp(4rem,14vw,17rem)]">
                <RevealText text={line} delay={i * 0.12} />
              </span>
            ))}
          </h2>

          <div className="mt-24 max-w-2xl">
            <Reveal>
              <p className="text-xl leading-relaxed text-bone/70">{CONTACT.copy}</p>
              <div className="mt-10">
                <MagneticButton
                  href={`mailto:${IDENTITY.email}`}
                  cursorLabel="Write"
                  className="text-3xl md:text-5xl !tracking-normal !text-bone"
                >
                  <span className="font-display font-light lowercase !normal-case">
                    {IDENTITY.email}
                  </span>
                  <ArrowUpRight size={28} strokeWidth={1} />
                </MagneticButton>
              </div>
              <div className="mt-6 flex items-center gap-2 font-mono text-micro uppercase text-bone/40">
                <MapPin size={12} />
                {IDENTITY.location}
              </div>
            </Reveal>
          </div>
        </div>
      </div>

      {/* Direct message form */}
      <div className="border-t border-bone/10 px-8 py-24">
        <div className="mx-auto max-w-[1600px]">
          <Reveal>
            <MessageCard />
          </Reveal>
        </div>
      </div>

      {/* Footer rail */}
      <footer className="border-t border-bone/10 px-8 py-8">
        <div className="mx-auto flex max-w-[1600px] items-center justify-between font-mono text-micro uppercase text-bone/40">
          <div>© MMXXVII — {IDENTITY.name}</div>
          <div>From idea → model → product.</div>
          <WaveText text="End of transmission" />
        </div>
      </footer>
    </section>
  );
}

/** The card's own colours. Nothing outside it uses them. */
const HUD_TOKENS =
  "[--hud:#3DFFA2] [--hud-card:#0B0E0C] [--hud-text:#F4F1EA] [--hud-muted:#8E8C90] [--hud-line:#6B6A70] [--hud-error:#FF8A6B]";

/** Each corner, and how far outside it the bracket starts. */
const CORNERS = [
  { edges: "left-0 top-0 border-l-2 border-t-2", x: -12, y: -12 },
  { edges: "right-0 top-0 border-r-2 border-t-2", x: 12, y: -12 },
  { edges: "bottom-0 left-0 border-b-2 border-l-2", x: -12, y: 12 },
  { edges: "bottom-0 right-0 border-b-2 border-r-2", x: 12, y: 12 },
] as const;

/**
 * Settle into the corners once, late enough to be seen through the card's own
 * fade, and reach further along the edges while the form has focus.
 */
function CornerBrackets() {
  return (
    <MotionConfig reducedMotion="user">
      <motion.div
        aria-hidden
        initial="outside"
        whileInView="settled"
        viewport={{ once: true, amount: 0.3 }}
        className="pointer-events-none absolute inset-0 drop-shadow-[0_0_10px_rgba(61,255,162,0.28)]"
      >
        {CORNERS.map(({ edges, x, y }) => (
          <motion.span
            key={edges}
            variants={{ outside: { x, y }, settled: { x: 0, y: 0 } }}
            transition={{ duration: 0.5, ease: "easeOut", delay: 0.6 }}
            className={`absolute h-[28px] w-[28px] border-[color:var(--hud)] transition-[width,height] duration-200 ease-out group-focus-within/card:h-[40px] group-focus-within/card:w-[40px] ${edges}`}
          />
        ))}
      </motion.div>
    </MotionConfig>
  );
}

/**
 * The form's card. Once a message is sent it folds into a bird and flies off,
 * leaving a note in its place. With reduced motion the note simply appears.
 */
function MessageCard() {
  const [phase, setPhase] = useState<"form" | "folding" | "sent">("form");
  const [covered, setCovered] = useState(false);
  const reduced = useReducedMotion();
  const cardRef = useRef<HTMLDivElement>(null);
  const noteRef = useRef<HTMLDivElement>(null);
  const stop = useRef<(() => void) | null>(null);

  useEffect(() => () => stop.current?.(), []);

  // The button that had focus is gone, so carry the visitor to the note.
  useEffect(() => {
    if (phase === "sent") noteRef.current?.focus({ preventScroll: true });
  }, [phase]);

  const onSent = () => {
    if (reduced || !cardRef.current) {
      setCovered(true);
      setPhase("sent");
      return;
    }
    setPhase("folding");
    stop.current = foldToBird({
      target: cardRef.current,
      onCovered: () => setCovered(true),
      onTakeOff: () => setPhase("sent"),
    });
  };

  const writeAnother = () => {
    setCovered(false);
    setPhase("form");
  };

  return (
    <div className={`relative mx-auto max-w-2xl ${HUD_TOKENS}`}>
      <motion.div
        ref={cardRef}
        initial={false}
        animate={{ opacity: covered ? 0 : 1 }}
        transition={{ duration: covered ? 0 : 0.5 }}
        className={`group/card relative bg-[color:var(--hud-card)] p-10 text-[color:var(--hud-text)] sm:p-14 ${
          covered ? "invisible" : ""
        } ${phase === "folding" ? "pointer-events-none" : ""}`}
      >
        <CornerBrackets />
        <div className="flex items-center gap-3 font-mono text-micro uppercase text-[color:var(--hud)]">
          <motion.span
            animate={{ opacity: [1, 0.25, 1], scale: [1, 1.4, 1] }}
            transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
            className="h-1.5 w-1.5 rounded-full bg-[color:var(--hud)]"
          />
          Or, write directly
        </div>
        <div className="mt-8">
          <ContactForm onSent={onSent} />
        </div>
      </motion.div>

      {phase === "sent" && (
        <motion.div
          ref={noteRef}
          tabIndex={-1}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: reduced ? 0 : 0.8, delay: reduced ? 0 : 0.5 }}
          className="absolute inset-0 flex items-center justify-center text-center outline-none"
        >
          {/* Solid, because the hero figure drifts behind it. */}
          <div className="group/card relative flex flex-col items-center gap-6 bg-[color:var(--hud-card)] px-8 py-10 sm:px-14">
            <CornerBrackets />
            <p
              role="status"
              className="font-mono text-lg uppercase tracking-widest text-[color:var(--hud)] sm:text-2xl"
            >
              Sent, I&apos;ll reply soon.
            </p>
            <button
              type="button"
              onClick={writeAnother}
              className="font-mono text-micro uppercase text-[color:var(--hud-muted)] underline underline-offset-4 transition-colors hover:text-[color:var(--hud-text)]"
            >
              Write another
            </button>
          </div>
        </motion.div>
      )}
    </div>
  );
}

function ContactForm({ onSent }: { onSent: () => void }) {
  const [values, setValues] = useState({ name: "", email: "", message: "" });
  const [status, setStatus] = useState<"idle" | "sending" | "error">("idle");

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setStatus("sending");
    try {
      const res = await fetch("https://api.web3forms.com/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          access_key: process.env.NEXT_PUBLIC_WEB3FORMS_KEY,
          subject: "New portfolio inquiry",
          from_name: values.name,
          email: values.email,
          message: values.message,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setStatus("idle");
        setValues({ name: "", email: "", message: "" });
        onSent();
      } else {
        setStatus("error");
      }
    } catch {
      setStatus("error");
    }
  };

  const fieldClass =
    "w-full border-b border-[color:var(--hud-line)] bg-transparent py-3 font-display text-lg font-light text-[color:var(--hud-text)] outline-none transition placeholder:text-[color:var(--hud-muted)] placeholder:opacity-100 focus:border-[color:var(--hud)] focus:shadow-[0_8px_14px_-8px_var(--hud)]";

  return (
    <form onSubmit={handleSubmit} className="space-y-8">
      <div className="grid grid-cols-1 gap-8 sm:grid-cols-2">
        <div>
          <label className="font-mono text-micro font-bold uppercase text-[color:var(--hud-text)]">Name</label>
          <div className="mt-2">
            <input
              required
              value={values.name}
              onChange={(e) => setValues((v) => ({ ...v, name: e.target.value }))}
              placeholder="Your name"
              className={fieldClass}
            />
          </div>
        </div>
        <div>
          <label className="font-mono text-micro font-bold uppercase text-[color:var(--hud-text)]">Email</label>
          <div className="mt-2">
            <input
              required
              type="email"
              value={values.email}
              onChange={(e) => setValues((v) => ({ ...v, email: e.target.value }))}
              placeholder="you@domain.com"
              className={fieldClass}
            />
          </div>
        </div>
      </div>

      <div>
        <label className="font-mono text-micro font-bold uppercase text-[color:var(--hud-text)]">Message</label>
        <div className="mt-2">
          <textarea
            required
            rows={4}
            value={values.message}
            onChange={(e) => setValues((v) => ({ ...v, message: e.target.value }))}
            placeholder="What are you building?"
            className={`block resize-none ${fieldClass}`}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-4">
        <MagneticButton
          type="submit"
          disabled={status === "sending"}
          cursorLabel="Send"
          className="rounded-full bg-[color:var(--hud)] px-6 py-3 text-[#0A0908] transition-shadow focus-visible:shadow-[0_0_24px_-2px_var(--hud)] enabled:hover:shadow-[0_0_24px_-2px_var(--hud)] disabled:opacity-50"
        >
          <span>{status === "sending" ? "Sending…" : "Send message"}</span>
          <Send size={14} />
        </MagneticButton>

        {status === "error" && (
          <span className="font-mono text-micro uppercase text-[color:var(--hud-error)]">
            Something went wrong — email me directly instead.
          </span>
        )}
      </div>
    </form>
  );
}

function WaveText({ text }: { text: string }) {
  return (
    <span className="inline-block">
      {text.split("").map((ch, i) => (
        <motion.span
          key={i}
          className="inline-block"
          animate={{ y: [0, -3, 0] }}
          transition={{
            duration: 1.4,
            repeat: Infinity,
            ease: "easeInOut",
            delay: i * 0.05,
          }}
        >
          {ch === " " ? " " : ch}
        </motion.span>
      ))}
    </span>
  );
}

function DoodleArrow({ d, head, className }: { d: string; head: string; className: string }) {
  return (
    <svg aria-hidden viewBox="0 0 100 100" className={className}>
      <path
        d={d}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
      <path
        d={d}
        transform="translate(0.8 0.6) rotate(0.6 50 50)"
        fill="none"
        stroke="currentColor"
        strokeWidth="0.75"
        strokeLinecap="round"
        opacity="0.6"
      />
      <path
        d={head}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ChannelIcon({
  icon: Icon,
  href,
  label,
  index = 0,
}: {
  icon: LucideIcon;
  href: string;
  label: string;
  index?: number;
}) {
  return (
    <motion.a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      data-cursor="Open"
      aria-label={label}
      animate={{ y: [0, -6, 0] }}
      transition={{
        duration: 2.6,
        repeat: Infinity,
        ease: "easeInOut",
        delay: index * 0.25,
      }}
      className="flex h-14 w-14 items-center justify-center rounded-full bg-bone text-ink shadow-[0_0_24px_-4px_rgba(244,241,234,0.4)] transition-colors hover:bg-white"
    >
      <Icon size={22} strokeWidth={1.75} />
    </motion.a>
  );
}
