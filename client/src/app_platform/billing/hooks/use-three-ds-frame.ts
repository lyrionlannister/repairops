import { useEffect, useRef } from "react";

// El marco aislado tiene origen "null": se identifica por su ventana, y el
// destino del mensaje solo puede ser "*". El HTML es el que mandó el banco y va
// a una ventana que creó esta misma página.
export const useThreeDsFrame = (html: string) => {
  const frameRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    const send = (event: MessageEvent) => {
      const frame = frameRef.current?.contentWindow;
      if (!frame || event.source !== frame) return;
      if ((event.data as { type?: string } | null)?.type !== "three-ds-ready") return;
      frame.postMessage({ type: "three-ds-html", html }, "*");
    };
    window.addEventListener("message", send);
    return () => window.removeEventListener("message", send);
  }, [html]);

  return frameRef;
};
