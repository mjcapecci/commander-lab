import type { Metadata } from "next";
import Link from "next/link";

import { LegalPage, OperatorContact, OperatorName } from "@/components/legal";

export const metadata: Metadata = { title: "Privacy" };

export default function Page() {
  return (
    <LegalPage title="Privacy" updated="December 17, 2026">
      <section>
        <p>
          Commander Lab is run by <OperatorName />. This page explains what the app keeps about you, who else sees
          it, and how to have it removed.
        </p>
      </section>

      <section>
        <h2>What we store</h2>
        <ul>
          <li>Your account: email address, name and, if you sign in with Google or Discord, your profile picture.</li>
          <li>Your password, hashed. We never see or store it in plain text.</li>
          <li>Your sign-in sessions, including the IP address and browser they came from.</li>
          <li>Your decks: the decklists you import, the edits you make and any AI analysis you ask for.</li>
          <li>
            Share links: if you choose Share on a deck, anyone with the link can view that deck (its cards and
            analysis, not your name or email) until you press Stop sharing. Shared pages ask search engines not to
            index them.
          </li>
          <li>
            Deck coach chat: the messages you send the coach and its replies, saved per deck (up to the latest 200)
            until you clear the history or delete the deck. They are sent to Anthropic, with your decklist, each time
            you send a message.
          </li>
          <li>Your saved goldfish games: the date, mulligans, turns, lands, spells cast and commander cast turn from each game you end.</li>
          <li>Usage counts used for limits, such as how many AI requests and imports you made each day.</li>
          <li>Short-lived counts of sign-in attempts by IP address, to slow down abuse.</li>
        </ul>
      </section>

      <section>
        <h2>AI features</h2>
        <p>
          When you use an AI feature, the data it needs is sent to Anthropic, which runs the AI model. That means your
          decklist when you ask for an analysis, the current game when you ask the goldfish coach for advice, and the
          screenshots or photos you upload to import a deck. Uploaded images are sent straight to Anthropic and are
          not stored by Commander Lab. See{" "}
          <a href="https://www.anthropic.com/legal/privacy" className="link" target="_blank" rel="noreferrer">
            Anthropic&apos;s privacy policy
          </a>{" "}
          for how they handle it.
        </p>
      </section>

      <section>
        <h2>Other services</h2>
        <ul>
          <li>
            Card data comes from Scryfall. Card names are looked up from our server, and card images load from
            Scryfall in your browser.
          </li>
          <li>
            Your email address is sent to our mail provider, Resend, to deliver account emails such as verification and
            password reset links.
          </li>
          <li>If you sign in with Google or Discord, they share your name, email address and profile picture with us.</li>
        </ul>
        <p>We don&apos;t sell your data or share it with anyone else.</p>
      </section>

      <section>
        <h2>Cookies</h2>
        <p>
          Commander Lab uses only essential cookies: the session cookie that keeps you signed in. There are no
          analytics, ad or tracking cookies, and no third-party trackers. Your light or dark theme choice is saved in
          your browser and never sent to us.
        </p>
      </section>

      <section>
        <h2>Deleting your account</h2>
        <p>
          You can delete your account yourself on the <Link href="/settings" className="underline">settings page</Link>.
          You confirm with your email and your password (or by signing in again with your provider). Your decks,
          sessions, linked sign-in accounts and usage records are deleted immediately and can&apos;t be recovered.
          If you can&apos;t sign in,
          contact <OperatorContact /> from the email address on your account.
        </p>
      </section>

      <section>
        <h2>Questions</h2>
        <p>
          Contact <OperatorContact />.
        </p>
      </section>
    </LegalPage>
  );
}
