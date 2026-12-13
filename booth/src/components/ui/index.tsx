import type { ComponentPropsWithoutRef, ComponentPropsWithRef } from "react";
export function Button(props: ComponentPropsWithoutRef<"button">) {
  return <button type="button" {...props} />;
}
export function Input(props: ComponentPropsWithRef<"input">) {
  return <input {...props} />;
}
