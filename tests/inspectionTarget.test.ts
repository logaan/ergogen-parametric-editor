import type { FocusEvent } from "react";
import { expect, it, vi } from "vitest";
import {
  inspectionTarget,
  inspectorHandlers,
} from "../src/controllers/inspector";
import { keyPath } from "../src/models/design";

const key = {
  name: "matrix_index_home",
  zone: "matrix",
  column: "index",
  row: "home",
  mirrored: false,
  width: 18,
  height: 18,
  x: 5,
  y: 14,
  r: 30,
};
const center = { x: 25, y: 10 };

it("inspects the current level unless Layers selects a specific item", () => {
  const path = keyPath(key);
  expect(inspectionTarget([], undefined, center)).toEqual({
    level: "zone",
    center,
  });
  expect(inspectionTarget(path.slice(0, 3), undefined, center)).toEqual({
    level: "column",
    center,
  });
  expect(inspectionTarget([], path, center)).toEqual({
    level: "key",
    center: undefined,
  });
});

it("moves a group by the change in its center regardless of the clicked key", () => {
  const transform = vi.fn();
  const handlers = inspectorHandlers(
    key,
    transform,
    vi.fn(),
    vi.fn(),
    vi.fn(),
    center,
  );
  handlers.geometryBlur({
    currentTarget: {
      name: "x",
      valueAsNumber: 27,
      defaultValue: "25",
      validity: { valid: true },
    },
  } as FocusEvent<HTMLInputElement>);
  expect(transform).toHaveBeenCalledWith(key, { x: 7 });
});
