import { createFileRoute } from "@tanstack/react-router";
import { CityGame } from "../components/CityGame";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Neon Bay — Top-down City Game" },
      { name: "description", content: "Drive, steal cars and outrun the police in a neon city." },
    ],
  }),
  component: CityGame,
});
