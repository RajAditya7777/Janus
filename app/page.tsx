import { Nav } from "@/components/site/Nav";
import { Reveal } from "@/components/site/Reveal";
import { Cta, Customers, Footer, Hero, Integrations, Route, Services, Work } from "@/components/site/Sections";

export default function Home() {
  return (
    <>
      <Nav />
      <main>
        <Hero />
        <Work />
        <Customers />
        <Route />
        <Services />
        <Integrations />
        <Cta />
      </main>
      <Footer />
      <Reveal />
    </>
  );
}
