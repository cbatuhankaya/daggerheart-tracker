import React from "react";
import * as THREE from "three";
import { Die } from "../types/Die";
import { RoundedDiceMesh } from "../meshes/rounded/RoundedDiceMesh";
import { DiceMaterial } from "../materials/DiceMaterial";

type DiceProps = JSX.IntrinsicElements["group"] & { die: Die };

export const Dice = React.forwardRef<THREE.Group, DiceProps>(
  ({ die, children, ...props }, ref) => {
    return (
      <RoundedDiceMesh diceType={die.type} {...props} ref={ref}>
        <DiceMaterial diceStyle={die.style} />
        {children}
      </RoundedDiceMesh>
    );
  }
);
