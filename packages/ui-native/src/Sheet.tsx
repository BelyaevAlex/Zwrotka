import BottomSheet, { type BottomSheetProps } from "@gorhom/bottom-sheet";
import React, { forwardRef, type ReactNode } from "react";
import { useTheme } from "./theme";

export interface SheetProps {
  /** Snap points, e.g. ["32%", "60%", "92%"]. */
  snapPoints: BottomSheetProps["snapPoints"];
  index?: number;
  children: ReactNode;
  onChange?: BottomSheetProps["onChange"];
  /** Bottom inset so the sheet content clears a floating tab bar. */
  bottomInset?: number;
  /** Shared value receiving the sheet's top position (to float controls above it). */
  animatedPosition?: BottomSheetProps["animatedPosition"];
}

/** Themed persistent bottom sheet (map screen). Wraps @gorhom/bottom-sheet. */
export const Sheet = forwardRef<BottomSheet, SheetProps>(function Sheet(
  { snapPoints, index = 0, children, onChange, bottomInset, animatedPosition },
  ref,
) {
  const { colors, radius } = useTheme();
  return (
    <BottomSheet
      ref={ref}
      index={index}
      snapPoints={snapPoints}
      onChange={onChange}
      bottomInset={bottomInset}
      animatedPosition={animatedPosition}
      enableDynamicSizing={false}
      keyboardBehavior="extend"
      backgroundStyle={{
        backgroundColor: colors.surface,
        borderTopLeftRadius: radius.xl,
        borderTopRightRadius: radius.xl,
      }}
      handleIndicatorStyle={{ backgroundColor: colors.borderStrong, width: 40 }}
    >
      {children}
    </BottomSheet>
  );
});

export type SheetRef = BottomSheet;
export {
  BottomSheetFlatList as SheetFlatList,
  BottomSheetScrollView as SheetScrollView,
  BottomSheetTextInput as SheetTextInput,
  BottomSheetView as SheetView,
} from "@gorhom/bottom-sheet";
