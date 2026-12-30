import type { AgentStatus, CastId, PetId } from "../types";
import { charSheetUrlForCast, petSheetUrl } from "../office/pixelArtRenderer";

interface AgentCharacterProps {
  seed: string;
  castIndex?: number;
  castId?: CastId;
  status: AgentStatus;
}

/**
 * Renders a crisp 3x integer-scaled 16x32 pixel character portrait from the
 * active cast's 128x96 MIT sprite sheet (col 1 = standing front, col 5 = reading report).
 */
export function AgentCharacter({
  seed,
  castIndex,
  castId = "tech",
  status,
}: AgentCharacterProps) {
  const src = charSheetUrlForCast(seed, castIndex, castId);
  const col = status === "thinking" || status === "waiting" ? 5 : 1;
  const animClass =
    status === "working" || status === "waiting" ? "anim-typing" : "";

  return (
    <div className="pixel-card-avatar" aria-hidden="true">
      <div
        className={`pixel-portrait ${animClass}`}
        style={{
          backgroundImage: `url(${src})`,
          backgroundPosition: `${-col * 48}px -3px`,
        }}
      />
    </div>
  );
}

/** Crisp 2x integer-scaled sitting pixel pet (`gitcat` or `shiba`, 96x96 sheet row 0 col 3). */
export function OfficeCat({ petId = "gitcat" }: { petId?: PetId }) {
  return (
    <div
      className="pixel-header-cat"
      aria-hidden="true"
      style={{
        backgroundImage: `url(${petSheetUrl(petId)})`,
      }}
    />
  );
}
