import { UtnLogo } from "./Logos";

/** Emblema de los Centenario Awards: el escudo de la UTN. */
export function AwardsMark({ className }: { className?: string }) {
  return <UtnLogo className={className} wordmark={false} />;
}
