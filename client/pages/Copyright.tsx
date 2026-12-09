import { Layout } from "@/components/Layout";

export default function Copyright() {
  return (
    <Layout>
      <section className="py-16 md:py-24">
        <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
          <h1 className="text-4xl font-bold text-foreground mb-2">Copyright Policy</h1>
          <p className="text-sm text-muted-foreground mb-12">Last updated: December 7, 2026</p>

          <div className="space-y-10 text-foreground">

            <section>
              <h2 className="text-xl font-semibold mb-3">1. Our Position</h2>
              <p className="text-muted-foreground leading-relaxed">
                Werkpages respects the intellectual property rights of others. Users must not
                submit material that infringes another person&rsquo;s copyright.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-semibold mb-3">2. Reporting Copyright Infringement</h2>
              <p className="text-muted-foreground leading-relaxed">
                If you believe material on the Service infringes your copyright, or you are authorized to
                act for the copyright owner, email contact@werkpages.com.
              </p>
              <p className="text-muted-foreground leading-relaxed mt-3">Please include:</p>
              <ul className="list-disc list-inside space-y-2 text-muted-foreground mt-3">
                <li>Your name and an email address where we can contact you.</li>
                <li>Identification of the copyrighted work.</li>
                <li>The URL or other information identifying the material on the Service.</li>
                <li>
                  An explanation of the alleged infringement and your ownership of the copyright or
                  authority to act for its owner.
                </li>
                <li>Confirmation that the information you provide is accurate to the best of your knowledge.</li>
              </ul>
              <p className="text-muted-foreground leading-relaxed mt-3">
                We may request additional information reasonably necessary to assess your complaint. These
                instructions do not replace any requirements for notices under applicable law.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-semibold mb-3">3. Handling Complaints</h2>
              <p className="text-muted-foreground leading-relaxed">
                We assess copyright complaints and may remove or restrict access to material where
                appropriate.
              </p>
              <p className="text-muted-foreground leading-relaxed mt-3">
                We may contact the person responsible for the material and share information reasonably
                necessary to assess or respond to the complaint, or as required by law. Personal
                information is handled in accordance with our Privacy Policy and applicable law.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-semibold mb-3">4. Disputing a Removal</h2>
              <p className="text-muted-foreground leading-relaxed">
                If your material was removed and you believe the removal was mistaken, email
                contact@werkpages.com. Identify the material and explain why you believe its use was
                authorized or otherwise lawful.
              </p>
              <p className="text-muted-foreground leading-relaxed mt-3">
                We may request supporting information and may restore material where appropriate, subject
                to applicable law.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-semibold mb-3">5. Infringement and Misuse</h2>
              <p className="text-muted-foreground leading-relaxed">
                You must not knowingly submit false or misleading copyright complaints or responses. We
                may restrict or terminate accounts used for infringement or abuse of the complaint
                process.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-semibold mb-3">6. Other Complaints</h2>
              <p className="text-muted-foreground leading-relaxed">
                For inaccurate profiles, mistaken identity, ratings concerns, or other alleged violations
                of our Terms of Service, use the reporting tools on the Service or email
                contact@werkpages.com. You do not need an account to contact us.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-semibold mb-3">7. Our Rights</h2>
              <p className="text-muted-foreground leading-relaxed">
                Nothing in this policy grants permission to use our content or limits our rights under
                sections 9 and 10 of our Terms of Service.
              </p>
            </section>

          </div>
        </div>
      </section>
    </Layout>
  );
}
