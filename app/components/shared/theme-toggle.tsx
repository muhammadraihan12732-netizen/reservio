import { Moon, Sun } from "lucide-react";
import { Button } from "~/components/ui/button";
import { useTheme } from "~/hooks/use-theme";

export function ThemeToggle() {
  const { theme, toggle } = useTheme();
  return (
    <Button variant="ghost" size="icon" onClick={toggle} aria-label={theme === "dark" ? "Ganti ke tema terang" : "Ganti ke tema gelap"}>
      {theme === "dark" ? <Sun /> : <Moon />}
    </Button>
  );
}
