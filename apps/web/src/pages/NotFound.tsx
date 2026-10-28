import { Button, SectionHeading } from "@bottlemap/ui";

export function NotFound() {
  return (
    <section className="web-section web-hero">
      <SectionHeading
        as="h1"
        align="center"
        title="Nie ma takiej strony"
        description="Sprawdź adres albo wróć na start."
      />
      <Button href="/">Strona główna</Button>
    </section>
  );
}
