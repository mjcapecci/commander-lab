import type { Metadata } from "next";
import Link from "next/link";

import { LegalPage, OperatorContact, OperatorName } from "@/components/legal";

export const metadata: Metadata = { title: "Terms" };

export default function Page() {
  return (
    <LegalPage title="Terms of use" updated="December 17, 2026">
      <section>
        <p>
          Commander Lab is a free tool for importing, analyzing and practicing Magic: The Gathering Commander decks,
          run by <OperatorName />. By using it you agree to these terms.
        </p>
      </section>

      <section>
        <h2>Your account</h2>
        <ul>
          <li>Give a real email address and keep your password to yourself.</li>
          <li>You&apos;re responsible for what happens under your account.</li>
        </ul>
      </section>

      <section>
        <h2>Your decks</h2>
        <p>
          Your decklists and notes stay yours. You let us store and process them so the app can work, including sending
          them to our AI provider when you use an AI feature (see the <Link href="/privacy" className="link">privacy page</Link>).
          Only upload images you have the right to share.
        </p>
      </section>

      <section>
        <h2>Fair use</h2>
        <ul>
          <li>Don&apos;t try to get around usage limits, break the app or get into other people&apos;s accounts.</li>
          <li>Don&apos;t scrape the app or use it to send large amounts of automated traffic.</li>
          <li>Don&apos;t use it for anything illegal.</li>
        </ul>
        <p>We may suspend or delete accounts that break these rules.</p>
      </section>

      <section>
        <h2>AI advice</h2>
        <p>
          AI analysis and coaching can be wrong. Treat it as a suggestion, and check card rulings against official
          sources.
        </p>
      </section>

      <section>
        <h2>No guarantees</h2>
        <p>
          Commander Lab is provided as is, without warranties. It may change, go down or shut down, and features or
          limits may change at any time. Keep your own copy of any decklist you care about. To the extent the law
          allows, we aren&apos;t liable for losses from using it.
        </p>
      </section>

      <section>
        <h2>Magic: The Gathering</h2>
        <p>
          Commander Lab is unofficial Fan Content permitted under the{" "}
          <a
            href="https://company.wizards.com/en/legal/fancontentpolicy"
            className="link"
            target="_blank"
            rel="noreferrer"
          >
            Fan Content Policy
          </a>
          . It is not approved or endorsed by Wizards of the Coast. Card names, text and images are property of Wizards
          of the Coast LLC. Card data and images come from{" "}
          <a href="https://scryfall.com" className="link" target="_blank" rel="noreferrer">
            Scryfall
          </a>
          .
        </p>
      </section>

      <section>
        <h2>Changes</h2>
        <p>
          We may update these terms. The date at the top shows the latest version. Questions go to <OperatorContact />.
        </p>
      </section>
    </LegalPage>
  );
}
