import type { FC } from "react";
import { useThreeDsFrame } from "../hooks/use-three-ds-frame";
import { THREE_DS_PAGE } from "../utils/three-ds";
import type { ThreeDsFrameProps } from "../props/three-ds-verification-props";

export const ThreeDsFrame: FC<ThreeDsFrameProps> = ({ html }) => {
  const frameRef = useThreeDsFrame(html);

  return (
    <iframe
      ref={frameRef}
      src={THREE_DS_PAGE}
      title="Verificación del banco"
      sandbox="allow-scripts allow-forms"
      className="h-[60vh] min-h-96 w-full rounded-lg border border-gray-200 bg-white dark:border-gray-800"
    />
  );
};
