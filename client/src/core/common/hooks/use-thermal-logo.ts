import { useEffect, useState } from "react";
import { prepareThermalLogo } from "../utils/thermal-logo";

export const useThermalLogo = (src?: string | null): string | null => {
  const [prepared, setPrepared] = useState<{ src: string; logo: string } | null>(null);

  useEffect(() => {
    if (!src) return;
    let active = true;
    prepareThermalLogo(src)
      .catch(() => src)
      .then((logo) => {
        if (active) setPrepared({ src, logo });
      });
    return () => {
      active = false;
    };
  }, [src]);

  if (!src) return null;
  return prepared?.src === src ? prepared.logo : null;
};
