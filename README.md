# BottleMap UI

Dark, minimal React components: buttons, navbar, pricing cards, a seamless logo marquee and more.
Plain CSS with variables, no Tailwind or runtime styling library. Typed with TypeScript.

![React](https://img.shields.io/badge/react-18%20%7C%2019-0485f7) ![License: MIT](https://img.shields.io/badge/license-MIT-3ddc84)

## Install

```bash
npm install github:BelyaevAlex/BottleMap
```

The package builds itself on install (`prepare` script). Then import the styles once, e.g. in your root layout:

```tsx
import "@bottlemap/ui/styles.css";
```

The kit uses [Inter](https://fonts.google.com/specimen/Inter). Load it yourself, or set `--bm-font` to another font.

## Quick start

```tsx
import { Navbar, Button, IconButton, IconLogIn, IconSettings, IconCompass } from "@bottlemap/ui";

export function Header() {
  return (
    <Navbar
      sticky
      brand={<>Acme</>}
      links={[{ label: "Features", href: "#features", icon: <IconCompass />, hasMenu: true }]}
      actions={
        <>
          <Button leftIcon={<IconLogIn />}>Sign in</Button>
          <IconButton aria-label="Settings" icon={<IconSettings />} />
        </>
      }
    />
  );
}
```

Wrap the page in `className="bm-root"` (or set your own background) to get the dark base.

## Components

| Component | What it is | Key props |
| --- | --- | --- |
| `Button` | Button, or a link when `href` is set | `variant`: `primary` · `secondary` · `ghost` · `white` · `discord`, `size`: `sm` · `md` · `lg`, `leftIcon`, `rightIcon`, `pill`, `fullWidth` |
| `IconButton` | Square icon-only button | `icon`, `aria-label` (required), `variant`: `subtle` · `ghost`, `size`, `href` |
| `Badge` | Small uppercase label | `tone`: `new` · `pro` · `soon` · `neutral` |
| `Switch` | On/off toggle (`role="switch"`) | `checked` / `defaultChecked`, `onCheckedChange` |
| `Card` | Surface for content | `variant`: `solid` · `glass` · `gradient` · `inset`, `padding`: `none` · `sm` · `md` · `lg` |
| `Navbar` | Brand, centred links, actions | `brand`, `links`, `actions`, `sticky` |
| `SectionHeading` | Title + description | `title`, `description`, `align`, `as` |
| `FeatureRow` | Text next to a visual, stacks on mobile | `title`, `description`, `visual`, `reverse` |
| `LogoMarquee` | Infinite logo strip with faded edges | `items`, `label`, `duration`, `gap`, `fade`, `reverse`, `pauseOnHover` |
| `PricingCard` | Plan card with a custom middle slot | `name`, `description`, `price`, `period`, `cta`, `variant`: `default` · `highlight` |
| `Stat` / `StatRow` | Big number with a label | `value`, `label` |
| `RangeSlider` | Stepped slider with tick labels | `steps`, `value`, `onChange`, `label` |
| `FeatureList` | ✓ / ✕ feature list | `items: { label, included?, badge? }[]`, `columns` |
| `LimitsTable` | Label / value rows | `rows`, `highlight` |
| `DiscordCard` | "Join our Discord" banner | `title`, `description`, `href`, `buttonLabel` |

Icons: `IconCheck`, `IconX`, `IconArrowRight`, `IconArrowUpRight`, `IconChevronDown`, `IconLogIn`, `IconSettings`, `IconCompass`, `IconServer`, `IconCreditCard`, `IconPlus`, `IconDiscord`. All take `size` and normal SVG props. Any other icon set (for example `lucide-react`) works too, because icon props accept any `ReactNode`.

### Pricing example

```tsx
const steps = [1, 2, 3, 5, 10];
const [i, setI] = useState(0);

<PricingCard
  variant="highlight"
  name="Pro"
  description="Everything, no limits."
  price={`$${(5.99 * steps[i]).toFixed(2)}`}
  period="/month"
  cta={<Button variant="white" rightIcon={<IconArrowRight size={16} />}>Start free trial</Button>}
>
  <Card variant="inset">
    <RangeSlider label="Servers" steps={steps} value={i} onChange={setI} />
  </Card>
</PricingCard>
<FeatureList items={[{ label: "Custom avatar" }, { label: "Audit logs", badge: <Badge tone="soon">Soon</Badge> }]} />
```

## Theming

Every color, radius and font is a CSS variable. Override them globally or on any wrapper:

```css
:root {
  --bm-accent: #1bd96a;
  --bm-accent-hover: #3be383;
  --bm-accent-text: #04130a;
  --bm-radius: 10px;
}
```

See the top of [`src/styles.css`](src/styles.css) for the full list.

## Accessibility

- Buttons and links keep native elements and a visible focus ring.
- `IconButton` requires `aria-label`.
- `Switch` uses `role="switch"` and `aria-checked`.
- `RangeSlider` is a native range input, so arrow keys work.
- `LogoMarquee` hides the duplicated copy from screen readers and stops moving with `prefers-reduced-motion`.

## Development

```bash
npm install
npm run dev          # playground with every component (Vite)
npm run typecheck
npm run build        # dist/: ESM, CJS, .d.ts and index.css
```

## License

[MIT](LICENSE)
