import { CenterHero } from "../Page";

/** Terms, Privacy and Imprint: the shared legal hero and a single readable column. */
export function LegalPage({ title, id, blocks }: { title: string; id: string; blocks: { tag: "p" | "li"; html: string }[] }) {
  return (
    <>
      <CenterHero id={`${id}-hero`} eyebrow="Legal" title={title} sub="Updated 01/20/26" still="dKpGPq7gdu6qCbaYaRcABV5Xo8.png" video="m96IuNRb1PQtEYrRghU6iYIbno.mp4" />
      <section className="legal" data-companion={`${id}-body`}>
        <div className="legal-col">
          {blocks.map((b, i) =>
            b.tag === "li" ? (
              <ul key={i}>
                <li dangerouslySetInnerHTML={{ __html: b.html }} />
              </ul>
            ) : (
              <p key={i} dangerouslySetInnerHTML={{ __html: b.html }} />
            ),
          )}
        </div>
      </section>
    </>
  );
}
