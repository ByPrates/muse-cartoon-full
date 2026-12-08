import React from "react";
import { Composition } from "remotion";
import { MuseShort } from "./videos/muse/MuseShort";

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="MuseShort"
        component={MuseShort}
        durationInFrames={1800}
        fps={30}
        width={1080}
        height={1920}
        defaultProps={{}}
      />
    </>
  );
};
