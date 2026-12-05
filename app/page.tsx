import Link from "next/link";
import Image from "next/image";
import { PrintQuoteCalculator } from "@/components/print-quote-calculator";
import { createClient } from "@/lib/supabase/server";

type Product = {
  id: string;
  name: string;
  description: string | null;
  price: number;
  stock: number;
  image_url: string | null;
};

const formatPrice = (value: number) =>
  `${new Intl.NumberFormat("en-US").format(value)} MMK`;

function isCloudinaryUrl(value: string | null): value is string {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === "res.cloudinary.com";
  } catch {
    return false;
  }
}

export default async function Home() {
  const supabase = await createClient();
  let productList: Product[] = [];
  let catalogUnavailable = !supabase;

  if (supabase) {
    const { data: products, error } = await supabase
      .from("products")
      .select("id, name, description, price, stock, image_url")
      .order("name", { ascending: true })
      .limit(6);

    if (error) {
      console.warn("Unable to fetch storefront products:", error.message);
      catalogUnavailable = true;
    }

    productList = (products ?? []) as Product[];
  }

  const featuredProduct = productList[0];
  const secondaryProducts = productList.slice(1, 3);

  return (
    <main className="min-w-0">
      <section className="mx-auto grid min-w-0 max-w-7xl items-center gap-10 px-5 py-14 sm:px-8 sm:py-20 lg:grid-cols-12 lg:gap-12 lg:px-10 lg:py-24">
        <div className="min-w-0 lg:col-span-5">
          <p className="mb-5 font-mono text-[10px] font-semibold tracking-[0.2em] text-[#a25330] sm:text-xs">
            YANGON · 3D FABRICATION STUDIO
          </p>
          <h1 className="max-w-xl font-display text-5xl leading-[0.98] tracking-tight text-[#141311] sm:text-6xl lg:text-7xl">
            Everyday objects, sculpted layer by layer.
          </h1>
          <p className="mt-6 max-w-lg text-base leading-7 text-[#6c6860] sm:text-lg">
            Thoughtful ready-made pieces and precise custom prints, made in Yangon.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/store" className="inline-flex min-h-12 items-center rounded-full bg-[#141311] px-6 text-sm font-semibold text-white transition hover:bg-[#35312b]">
              Explore Store
            </Link>
            <Link href="/#quote-calculator-title" className="glass-pill inline-flex min-h-12 items-center rounded-full px-6 text-sm font-semibold text-[#24211d] transition hover:bg-white">
              Custom Quote
            </Link>
          </div>
          <div className="mt-10 grid max-w-md grid-cols-3 gap-3 border-t border-black/10 pt-5">
            {[
              ["0.16 mm", "Fine Detail"],
              ["4-Color", "AMS"],
              ["24–48h", "Dispatch"],
            ].map(([value, label]) => (
              <div key={label}>
                <p className="font-mono text-sm font-semibold text-[#24211d]">{value}</p>
                <p className="mt-1 text-[10px] leading-4 text-[#817b71] sm:text-xs">{label}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="min-w-0 lg:col-span-7">
          <Link href="/store" className="group relative block min-w-0 overflow-hidden rounded-[2rem] shadow-[0_24px_70px_rgba(20,19,17,0.12)]">
            {featuredProduct && isCloudinaryUrl(featuredProduct.image_url) ? (
              <div className="relative aspect-[4/3] overflow-hidden bg-[#e6e1d7] sm:aspect-[16/10]">
                <Image src={featuredProduct.image_url} alt={featuredProduct.name} fill loading="eager" sizes="(max-width: 1024px) 100vw, 58vw" className="object-cover transition duration-700 group-hover:scale-[1.03]" />
                <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
                <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 border-t border-white/15 bg-black/45 p-4 backdrop-blur-md sm:p-6">
                  <div className="min-w-0">
                    <p className="font-mono text-[9px] tracking-[0.16em] text-white/70">FEATURED OBJECT</p>
                    <h2 className="mt-1 truncate font-display text-2xl text-white sm:text-3xl">{featuredProduct.name}</h2>
                  </div>
                  <span className="glass-pill shrink-0 rounded-full px-3 py-2 font-mono text-xs font-semibold text-[#141311]">{formatPrice(featuredProduct.price)}</span>
                </div>
              </div>
            ) : (
              <div className="flex aspect-[4/3] flex-col justify-between rounded-[2rem] bg-[radial-gradient(circle_at_75%_25%,rgba(200,109,59,.28),transparent_35%),linear-gradient(135deg,#d9d2c5,#eeeae2)] p-6 sm:aspect-[16/10] sm:p-9">
                <span className="glass-pill w-fit rounded-full px-4 py-2 font-mono text-[10px] tracking-wider text-[#514d46]">MADE WITH CARE IN YANGON</span>
                <div>
                  <p className="font-mono text-xs tracking-wider text-[#6c6860]">CUSTOM FABRICATION</p>
                  <p className="mt-2 max-w-sm font-display text-4xl leading-tight text-[#24211d] sm:text-5xl">From an idea to a finished print.</p>
                </div>
              </div>
            )}
          </Link>
          {secondaryProducts.length > 0 && (
            <div className="mt-4 grid min-w-0 grid-cols-2 gap-4">
              {secondaryProducts.map((product) => (
                <Link key={product.id} href="/store" className="group relative min-w-0 overflow-hidden rounded-2xl">
                  <div className="relative aspect-[16/9] bg-[#e6e1d7]">
                    {isCloudinaryUrl(product.image_url) ? (
                      <Image src={product.image_url} alt={product.name} fill sizes="(max-width: 640px) 50vw, 28vw" className="object-cover transition duration-500 group-hover:scale-[1.04]" />
                    ) : null}
                    <span className="glass-pill absolute bottom-2 left-2 max-w-[calc(100%-1rem)] truncate rounded-full px-3 py-1.5 text-xs font-medium text-[#24211d]">{product.name}</span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-5 py-14 sm:px-8 sm:py-20 lg:px-10">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="font-mono text-[10px] font-semibold tracking-[0.2em] text-[#a25330]">THE COLLECTION</p>
            <h2 className="mt-2 font-display text-4xl text-[#141311] sm:text-5xl">Featured objects</h2>
          </div>
          <Link href="/store" className="text-sm font-semibold text-[#514d46] transition hover:text-[#a25330]">View all in Store →</Link>
        </div>

        {productList.length === 0 ? (
          <div role={catalogUnavailable ? "status" : undefined} className="glass-card rounded-3xl p-10 text-center">
            {catalogUnavailable ? (
              <>
                <p className="font-medium text-[#24211d]">The product catalog is temporarily unavailable.</p>
                <p className="mt-2 text-sm text-[#6c6860]">Please try again in a little while.</p>
              </>
            ) : <p className="text-[#6c6860]">New pieces are on the way. Check back soon.</p>}
          </div>
        ) : (
          <div className={`mx-auto grid min-w-0 gap-5 ${productList.length === 1 ? "max-w-xl grid-cols-1" : productList.length === 2 ? "max-w-4xl sm:grid-cols-2" : "sm:grid-cols-2 lg:grid-cols-3"}`}>
            {productList.map((product) => (
              <Link href="/store" key={product.id} className="glass-card group min-w-0 overflow-hidden rounded-3xl transition hover:-translate-y-1 hover:shadow-xl">
                <div className="relative aspect-[4/3] overflow-hidden bg-[#e6e1d7]">
                  {isCloudinaryUrl(product.image_url) ? (
                    <Image src={product.image_url} alt={product.name} fill sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw" className="object-cover transition duration-500 group-hover:scale-[1.03]" />
                  ) : <div className="grid h-full place-items-center text-sm text-[#817b71]">Image unavailable</div>}
                  <span className="glass-pill absolute left-3 top-3 rounded-full px-3 py-1.5 font-mono text-[9px] font-semibold tracking-wide text-[#514d46]">
                    {product.stock > 0 ? `IN STOCK · ${product.stock}` : "PRE-ORDER"}
                  </span>
                </div>
                <div className="p-5">
                  <div className="flex min-w-0 items-start justify-between gap-3">
                    <h3 className="truncate font-display text-2xl text-[#24211d]">{product.name}</h3>
                    <span className="shrink-0 font-mono text-xs font-semibold text-[#514d46]">{formatPrice(product.price)}</span>
                  </div>
                  <p className="mt-2 line-clamp-2 min-h-10 text-sm leading-5 text-[#6c6860]">{product.description || "A thoughtfully designed 3D printed piece."}</p>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      <section className="mx-auto max-w-7xl px-5 py-12 sm:px-8 sm:py-16 lg:px-10">
        <div className="mb-7">
          <p className="font-mono text-[10px] font-semibold tracking-[0.2em] text-[#a25330]">MADE WITH INTENTION</p>
          <h2 className="mt-2 font-display text-4xl text-[#141311] sm:text-5xl">A considered process</h2>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          {[
            ["01", "Choose or send a file", "Select a ready-made object or share your model for a custom quote."],
            ["02", "Precision printing", "We prepare your design and print it with care, layer by layer."],
            ["03", "Easy KPay & delivery", "Confirm payment and arrange pickup or delivery in Yangon."],
          ].map(([number, title, description]) => (
            <article key={number} className="glass-card rounded-3xl p-6 sm:p-7">
              <p className="font-mono text-xs text-[#a25330]">{number}.</p>
              <h3 className="mt-4 font-display text-2xl text-[#24211d]">{title}</h3>
              <p className="mt-2 text-sm leading-6 text-[#6c6860]">{description}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-4 py-12 sm:px-6 sm:py-16">
        <PrintQuoteCalculator />
      </section>
    </main>
  );
}
