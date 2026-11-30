import type { ReactNode } from "react";
import { domMax, LazyMotion, MotionConfig } from "motion/react";

/** Gives every `m.` component its animation code and honours reduced motion. */
export function MotionRoot({ children }: { children: ReactNode }) {
  return (
    <LazyMotion features={domMax} strict>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </LazyMotion>
  );
}
