import BriefReadyApp from "@/components/BriefReadyApp";
import { BeamsBackground } from "@/components/ui/beams-background";

export default function Home() {
  return (
    <BeamsBackground intensity="medium" className="flex-1">
      <main>
        <BriefReadyApp />
      </main>
    </BeamsBackground>
  );
}
