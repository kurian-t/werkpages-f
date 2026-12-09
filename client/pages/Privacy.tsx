import { Layout } from "@/components/Layout";

export default function Privacy() {
  return (
    <Layout>
      <section className="py-16 md:py-24">
        <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
          <h1 className="text-4xl font-bold text-foreground mb-2">Privacy Policy</h1>
          <p className="text-sm text-muted-foreground mb-12">Last updated: December 7, 2026</p>

          <div className="space-y-10 text-foreground">

            <section>
              <h2 className="text-xl font-semibold mb-3">1. Introduction</h2>
              <p className="text-muted-foreground leading-relaxed">
                This Privacy Policy explains how Werkpages (&ldquo;we,&rdquo; &ldquo;us,&rdquo; or
                &ldquo;our&rdquo;) collects, uses, discloses, and retains personal information through the
                Service.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-semibold mb-3">2. Information We Collect</h2>
              <p className="text-muted-foreground leading-relaxed mb-3">We collect:</p>
              <ul className="list-disc list-inside space-y-2 text-muted-foreground">
                <li>
                  <span className="font-medium text-foreground">Account information:</span> name, email
                  address, username, and identifiers used to manage your account.
                </li>
                <li>
                  <span className="font-medium text-foreground">Submissions:</span> ratings, employment
                  details, searches, profile submissions, corrections, and reports you provide.
                </li>
                <li>
                  <span className="font-medium text-foreground">Unfinished ratings:</span> answers saved
                  while you complete a rating form, including answers saved before submission.
                </li>
                <li>
                  <span className="font-medium text-foreground">Manager information:</span> names, job
                  titles, employers, work locations, employment history, and supporting information
                  supplied by users or obtained from public sources.
                </li>
                <li>
                  <span className="font-medium text-foreground">Technical and usage information:</span> IP
                  addresses, browser and device information, pages visited, and interactions with the
                  Service.
                </li>
                <li>
                  <span className="font-medium text-foreground">Correspondence:</span> information you
                  provide when contacting us.
                </li>
              </ul>
            </section>

            <section>
              <h2 className="text-xl font-semibold mb-3">3. How We Use Information</h2>
              <p className="text-muted-foreground leading-relaxed mb-3">We use information to:</p>
              <ul className="list-disc list-inside space-y-2 text-muted-foreground">
                <li>Manage accounts and provide the directory and ratings features.</li>
                <li>Associate submissions with accounts and prevent duplicate or abusive submissions.</li>
                <li>
                  Assess submissions, identify duplicate profiles, and check professional information,
                  including through automated tools.
                </li>
                <li>Calculate and display ratings and aggregate statistics.</li>
                <li>Generate aggregate statistics from completed and unfinished rating responses.</li>
                <li>Investigate reports, respond to requests, and maintain security.</li>
                <li>Understand use of the Service and identify usability problems.</li>
                <li>Communicate about accounts and the Service.</li>
              </ul>
            </section>

            <section>
              <h2 className="text-xl font-semibold mb-3">4. Public Information and Ratings</h2>
              <p className="text-muted-foreground leading-relaxed">
                Manager profiles and their professional information are publicly accessible.
              </p>
              <p className="text-muted-foreground leading-relaxed mt-3">
                Published ratings display a randomly generated name for each rating rather than your
                account username. Employment dates are displayed unless you select the option to hide
                them. We retain an association between your rating and your account until you unlink it
                or close your account.
              </p>
              <p className="text-muted-foreground leading-relaxed mt-3">
                Unlinking a rating or closing your account removes its association with your account but
                does not erase the rating itself. It may remain published or be republished without your
                account attribution and continue to contribute to aggregate scores, subject to applicable
                law.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-semibold mb-3">5. Analytics and Browser Storage</h2>
              <p className="text-muted-foreground leading-relaxed">
                We use analytics to understand how visitors use the Service and identify usability
                problems. Cookies or similar browser storage may be used to support authentication,
                security, and analytics.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-semibold mb-3">6. Sharing and Service Providers</h2>
              <p className="text-muted-foreground leading-relaxed">
                We use service providers for authentication, hosting, security, communications, analytics,
                and automated assessment.
              </p>
              <p className="text-muted-foreground leading-relaxed mt-3">
                These providers process information relevant to their functions, including account
                information for authentication, technical and interaction information for analytics and
                security, and submitted professional information for automated assessment.
              </p>
              <p className="text-muted-foreground leading-relaxed mt-3">
                We may also disclose information where required or permitted by law, including to respond
                to valid legal demands.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-semibold mb-3">7. Retention</h2>
              <p className="text-muted-foreground leading-relaxed">
                We retain personal information for as long as reasonably necessary for the purposes
                described in this policy and to meet applicable legal requirements. Information no longer
                needed for those purposes is deleted or anonymized.
              </p>
              <p className="text-muted-foreground leading-relaxed mt-3">
                Closing your account removes the association between your account and your ratings.
                Ratings may remain published as described in section 4. Account information and other
                retained records remain subject to the retention limits described above.
              </p>
              <p className="text-muted-foreground leading-relaxed mt-3">
                Unfinished rating responses are retained for generating aggregate statistics and are
                subject to the same retention limits.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-semibold mb-3">8. Security</h2>
              <p className="text-muted-foreground leading-relaxed">
                We use technical and organizational safeguards appropriate to the sensitivity of the
                personal information.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-semibold mb-3">9. Your Rights and Choices</h2>
              <p className="text-muted-foreground leading-relaxed">
                Subject to applicable law, you may request access to your personal information,
                correction of inaccuracies, or withdrawal of consent to its collection, use, or
                disclosure.
              </p>
              <p className="text-muted-foreground leading-relaxed mt-3">
                Contact us using the details below. We may need to verify your identity before
                responding. Where withdrawing consent affects our ability to provide a feature, we will
                explain the consequences.
              </p>
              <p className="text-muted-foreground leading-relaxed mt-3">
                You may also raise a complaint with the Office of the Privacy Commissioner of Canada.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-semibold mb-3">10. Changes to This Policy</h2>
              <p className="text-muted-foreground leading-relaxed">
                We may update this policy and will identify the date of the revision. Where required by
                applicable law, we will notify you and obtain consent before introducing changes.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-semibold mb-3">11. Contact Us</h2>
              <p className="text-muted-foreground leading-relaxed">
                For privacy questions, complaints, or requests, contact our Privacy Officer at{" "}
                <a href="mailto:contact@werkpages.com" className="text-primary hover:underline">
                  contact@werkpages.com
                </a>
                .
              </p>
            </section>

          </div>
        </div>
      </section>
    </Layout>
  );
}
