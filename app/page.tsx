import BriefReadyApp from "@/components/BriefReadyApp";
import { KineticGrid } from "@/components/ui/kinetic-grid";

export default function Home() {
  return (
    <KineticGrid className="flex-1">
      <main>
        <BriefReadyApp />
      </main>
    </KineticGrid>
  );
}
