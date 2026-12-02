import Link from "next/link";
import { ArrowLink, CircleArrow, Eyebrow, GridLines, IMG, Roll } from "../ui";
import { Parallax } from "./Parallax";

/** Collage images in "Our Purpose", positioned relative to the section as on the live page. */
const COLLAGE: [img: string, x: number, y: number, w: number, h: number, speed: number][] = [
  ["DEGPinun2UptGdwOizCgAfEvVSY.png", 121, 232, 333, 444, 0.02],
  ["Po8Vu44eC7u0EGSFvIDMi6kPnE.webp", 613, 232, 214, 214, -0.08],
  ["lZq96tPbJlW0A40Wz6GsWCKm034.png", 1046, 311, 214, 285, 0.1],
  ["gIWby0ONGeK5beCo2lZfCKenndU.png", 781, 1118, 452, 301, 0.16],
  ["S2Vvhu2n1dfikev3VuKiQZwUCA.jpg", 216, 1871, 333, 222, -0.06],
  ["NE9VXK34XlGWX9WFsevmHZGBmg.png", 1059, 1871, 333, 444, 0.08],
  ["maEuo2IKPKnChGkGa7tdX4WSR2I.png", 48, 2334, 333, 333, 0.12],
  ["PP7pdHQrYV0zqPddJ6Iy8rLFw1M.png", 892, 2334, 452, 602, -0.02],
  ["zygf6Iy3zoSpAcdkHmU8rczLT5Y.png", 375, 3186, 690, 460, 0],
  ["92152zfWehygzAj6c54LvSNE.png", 1059, 4040, 333, 333, 0.1],
  ["ON73VNGwgnJHQNqHJMrp5zpq37g.jpg", 48, 4231, 333, 333, -0.06],
  ["z0K5rUKPVXRwzwmITMWI779T0MI.jpg", 720, 4421, 214, 284, 0.06],
];

const POINTS = [
  ["Hfo4RXqKlAxdEvVN618Wq31LlPw.svg", "We analyze invoice data, shipment flows, and payment history to price risk and select quality opportunities."],
  ["NnqJcolJyq8SOxWoNSkhKC9zBo.svg", "We provide insights into funded invoices, including balance, status, geo concentration, and realized returns."],
  ["M4FbE2hsJQqSZP3oMq0dnNUtLM4.svg", "We convert freight activity into investments with defined tenors, predictable repayment cycles, and diversified exposure."],
];

export function InvestorsPage() {
  return (
    <>
      <section className="ihero" data-companion="investors-hero">
        <Parallax className="ihero-media" speed={0.25}>
          <video src="/videos/YajuGkDPtRBIDePAQkhMIBzWso.mp4" autoPlay muted loop playsInline />
        </Parallax>
        <GridLines />
        <div className="wrap ihero-content reveal">
          <h1 className="t-h1">For Investors</h1>
          <p className="t-lead">Global trade finance moves slowly and costs too much. It&apos;s market ready for disruption.</p>
        </div>
        <div className="ihero-side reveal">
          <a href="#" className="imemo" data-companion="investors-memo-card">
            <img src={IMG("ROthF1FJsT5dicNExVom3Nk.png")} alt="" />
            <span className="imemo-text">
              <b>Investment Memo</b>
              <span>See how we’re revolutionizing freight financing.</span>
            </span>
            <CircleArrow />
          </a>
          <div className="ihero-btns">
            <a href="#" className="btn-glass t-mono" data-companion="investors-memo-button">
              <Roll>Investment Memo</Roll>
            </a>
            <Link href="/platform" className="btn-brand t-mono" data-companion="investors-learn-more">
              <Roll>Learn More</Roll>
            </Link>
          </div>
        </div>
      </section>

      <section className="iopp" data-companion="investors-opportunity">
        <div className="wrap">
          <div className="reveal">
            <Eyebrow>Opportunity</Eyebrow>
            <h2 className="t-h2 light">Get exposure to trade finance</h2>
          </div>
          <div className="iopp-media">
            <div className="iopp-frame" style={{ width: 519 }}>
              <Parallax speed={-0.12}>
                <img src={IMG("P7KoeXjJ5UldTuFfCaGOCMnO3lY.jpg")} alt="" />
              </Parallax>
            </div>
            <div className="iopp-frame" style={{ flex: 1 }}>
              <Parallax speed={-0.12}>
                <img src={IMG("k1yEsZh0ouw7Y3VNnw0zdEAWVc.jpg")} alt="" />
              </Parallax>
            </div>
          </div>
          <div className="iopp-points">
            {POINTS.map(([icon, text], i) => (
              <div key={i} className="ipoint reveal" data-companion={`investors-point-${i + 1}`}>
                <span className="ipoint-icon">
                  <img src={IMG(icon)} alt="" />
                </span>
                <p>{text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="ipurpose" data-companion="investors-memo">
        <div className="ipurpose-images" aria-hidden>
          {COLLAGE.map(([img, x, y, w, h, speed]) => (
            <Parallax key={img} className="ipic" speed={speed} style={{ left: `${(x / 1440) * 100}%`, top: y, width: w, height: h }}>
              <div className="ipic-inner">
                <img src={IMG(img)} alt="" />
              </div>
            </Parallax>
          ))}
        </div>
        <div className="ipurpose-sticky">
          <div className="ipurpose-text">
            <Eyebrow color="#fff">Investment Memo</Eyebrow>
            <h2>Invest in unlocked profits trapped in logistics operations.</h2>
            <ArrowLink href="#" color="#fff" data-companion="investors-request-memo">
              Request Investment Memo
            </ArrowLink>
          </div>
        </div>
      </section>
    </>
  );
}
