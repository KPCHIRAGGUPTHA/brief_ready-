import BriefReadyApp from "@/components/BriefReadyApp";
import { Intro } from "@/components/Intro";
import { KineticGrid } from "@/components/ui/kinetic-grid";

export default function Home() {
  return (
    <>
      <Intro />
      <KineticGrid className="flex-1">
        <main>
          <BriefReadyApp />
        </main>
      </KineticGrid>
    </>
  );
}
