// Creates (or recreates) a demo account and fills it with demo data, so the app can be tried
// without a home full of real products. Everything it writes is labelled as demo: products carry
// info_source 'demo' and the fictional brand "Pixelhof", receipts come from "Pixel Markt (DEMO)",
// the shopping list is called "(Demo)".
//
//   node scripts/demo/seed-demo.mjs --target local  --username <name> --password-file <path> [--reset]
//   node scripts/demo/seed-demo.mjs --target remote --username <name> --password-file <path> [--reset]
//
// local:  reads the URL and secret key from `npx supabase status`.
// remote: reads SUPABASE_URL and SUPABASE_SECRET_KEY from the environment.
// The password is read from a file so it never shows up in a command line, a log or this output.
// --reset deletes an existing account with that username first (all its data goes with it).

import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createClient } from '@supabase/supabase-js';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const target = arg('target');
const username = arg('username')?.trim().toLowerCase();
const passwordFile = arg('password-file');
const reset = process.argv.includes('--reset');
if (!['local', 'remote'].includes(target) || !username || !passwordFile) {
  console.error('Usage: --target local|remote --username <name> --password-file <path> [--reset]');
  process.exit(2);
}
const password = readFileSync(passwordFile, 'utf8').trim();
if (password.length < 10) throw new Error('The password must be at least 10 characters.');

let url;
let secret;
if (target === 'local') {
  const status = JSON.parse(
    execSync('npx supabase status -o json', { cwd: root, encoding: 'utf8' }),
  );
  url = status.API_URL;
  secret = status.SECRET_KEY ?? status.SERVICE_ROLE_KEY;
  if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(url))
    throw new Error('Local target is not local.');
} else {
  url = process.env.SUPABASE_URL;
  secret = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secret) throw new Error('Set SUPABASE_URL and SUPABASE_SECRET_KEY.');
}

const admin = createClient(url, secret, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const data = JSON.parse(readFileSync(join(here, 'demo-data.json'), 'utf8'));
const email = `${username}@pockethome.invalid`;

// --- helpers mirrored from the app ---------------------------------------------------------------
// src/sprites/hash.ts (FNV-1a over UTF-8 of the normalised name|brand key)
function fnv1a32(input) {
  let hash = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(input)) {
    hash ^= byte;
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}
function spriteSeedFor(name, brand) {
  const clean = (v) => v.normalize('NFC').trim().toLowerCase().replace(/\s+/g, ' ');
  return fnv1a32(brand && brand.trim() ? `${clean(name)}|${clean(brand)}` : clean(name));
}
// One template from each product's category list (src/features/inventory/categories.ts).
const TEMPLATES = {
  oats: 'box',
  milk: 'carton',
  spaghetti: 'box',
  sauce: 'jar',
  yogurt: 'jar',
  bananas: 'bag',
  bread: 'bag',
  eggs: 'box',
  gouda: 'carton',
  juice: 'carton',
  peanut: 'jar',
  veg: 'bag',
  dishsoap: 'bottle',
  tp: 'roll',
  toothpaste: 'tube',
};
// src/features/food/nutrition.ts scaleNutrition
const round = (n, step) => Math.round(n / step) * step;
function scaleNutrition(per100, grams) {
  if (!per100 || grams == null) return null;
  const out = {};
  if (typeof per100.energy_kcal === 'number') {
    out.energy_kcal = round((per100.energy_kcal * grams) / 100, 0.1);
  }
  for (const key of ['fat', 'saturated_fat', 'carbs', 'sugars', 'fiber', 'protein', 'salt']) {
    if (typeof per100[key] === 'number') out[key] = round((per100[key] * grams) / 100, 0.01);
  }
  return out;
}
const EU_REFERENCE_INTAKES = {
  energy_kcal: 2000,
  fat: 70,
  saturated_fat: 20,
  carbs: 260,
  sugars: 90,
  protein: 50,
  salt: 6,
};

function check(result, what) {
  if (result.error) throw new Error(`${what}: ${result.error.message}`);
  return result.data;
}

// --- account ------------------------------------------------------------------------------------
async function findUserId() {
  const rows = check(
    await admin.from('profiles').select('id').eq('username', username),
    'find profile',
  );
  return rows[0]?.id ?? null;
}

async function main() {
  let userId = await findUserId();
  if (userId && !reset) {
    throw new Error(`An account named ${username} exists. Pass --reset to recreate it.`);
  }
  if (userId) {
    check(await admin.auth.admin.deleteUser(userId), 'delete old account');
    console.log('Deleted the old demo account.');
  }
  const created = check(
    await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { username },
    }),
    'create account',
  );
  userId = created.user.id;
  console.log(`Created account ${username}.`);

  // Defaults (rooms, chores, work times) are seeded by a trigger on the profile row.
  const locations = check(
    await admin.from('locations').select('id, room, cabinet, shelf').eq('user_id', userId),
    'read places',
  );
  if (locations.length === 0) throw new Error('The account has no rooms: defaults did not run.');
  const placeId = ([room, cabinet, shelf]) => {
    const hit = locations.find(
      (l) => l.room === room && (l.cabinet ?? null) === cabinet && (l.shelf ?? null) === shelf,
    );
    if (!hit) throw new Error(`No place ${room} / ${cabinet} / ${shelf}`);
    return hit.id;
  };

  // --- products and stock ---------------------------------------------------------------------
  const byKey = {};
  const products = data.products.map((p) => {
    const brand = p.key === 'bananas' ? null : data.brand;
    const row = {
      id: randomUUID(),
      user_id: userId,
      name: p.name,
      brand,
      category: p.category,
      pack_size: p.pack_size,
      barcode: p.barcode,
      sprite_seed: spriteSeedFor(p.name, brand),
      sprite_template: TEMPLATES[p.key],
      is_important: ['milk', 'tp', 'dishsoap'].includes(p.key),
      min_unopened: p.min,
      full_name: p.full_name,
      receipt_names: [p.receipt_name],
      net_quantity: p.net_quantity,
      net_unit: p.net_unit,
      nutrition: p.nutrition,
      ingredients: p.ingredients,
      allergens: p.allergens,
      nutri_score: p.nutri_score,
      info_source: 'demo',
      serving_size: p.serving_size,
      needs_review: false,
    };
    byKey[p.key] = { ...p, row };
    return row;
  });
  check(await admin.from('products').insert(products), 'insert products');

  const stock = data.products.map((p) => ({
    id: randomUUID(),
    user_id: userId,
    product_id: byKey[p.key].row.id,
    location_id: placeId(p.place),
  }));
  check(await admin.from('stock_items').insert(stock), 'insert stock');
  stock.forEach((s, i) => (byKey[data.products[i].key].stockId = s.id));
  // Amounts go through the ledger, as in the app: one counted stocktake per item.
  const events = data.products.map((p) => ({
    user_id: userId,
    stock_item_id: byKey[p.key].stockId,
    delta_unopened: p.unopened,
    delta_open: p.open,
    reason: 'stocktake',
    occurred_at: new Date(Date.now() - 10 * 86400e3).toISOString(),
  }));
  check(await admin.from('stock_events').insert(events), 'insert stock events');
  console.log(`Added ${products.length} demo products with stock.`);

  // --- a week of meals ------------------------------------------------------------------------
  const plan = [
    [
      'breakfast',
      7,
      15,
      [
        ['oats', 60, 'g'],
        ['milk', 200, 'ml'],
        ['bananas', 120, 'g'],
      ],
    ],
    [
      'lunch',
      12,
      30,
      [
        ['bread', 100, 'g'],
        ['gouda', 30, 'g'],
      ],
    ],
    [
      'snack',
      16,
      0,
      [
        ['yogurt', 150, 'g'],
        ['juice', 200, 'ml'],
      ],
    ],
    [
      'dinner',
      19,
      0,
      [
        ['spaghetti', 125, 'g'],
        ['sauce', 150, 'g'],
      ],
    ],
  ];
  const variants = {
    dinner: [
      [
        ['spaghetti', 125, 'g'],
        ['sauce', 150, 'g'],
      ],
      [
        ['veg', 250, 'g'],
        ['bread', 50, 'g'],
        ['gouda', 30, 'g'],
      ],
      [
        ['spaghetti', 100, 'g'],
        ['veg', 150, 'g'],
      ],
    ],
    snack: [
      [
        ['yogurt', 150, 'g'],
        ['juice', 200, 'ml'],
      ],
      [
        ['bread', 50, 'g'],
        ['peanut', 20, 'g'],
      ],
      [['bananas', 120, 'g']],
    ],
  };
  const meals = [];
  const logs = [];
  const now = new Date();
  for (let daysAgo = 6; daysAgo >= 0; daysAgo -= 1) {
    for (const [type, hour, minute, defaultItems] of plan) {
      const at = new Date(now);
      at.setDate(at.getDate() - daysAgo);
      at.setHours(hour, minute, 0, 0);
      if (at > now) continue;
      // Skip a few meals so the days differ.
      if ((daysAgo === 2 && type === 'snack') || (daysAgo === 4 && type === 'lunch')) continue;
      const items = variants[type]?.[daysAgo % 3] ?? defaultItems;
      const meal = {
        id: randomUUID(),
        user_id: userId,
        title: type[0].toUpperCase() + type.slice(1),
        meal_type: type,
        eaten_at: at.toISOString(),
      };
      meals.push(meal);
      for (const [key, amount, unit] of items) {
        const p = byKey[key];
        logs.push({
          id: randomUUID(),
          user_id: userId,
          product_id: p.row.id,
          meal_id: meal.id,
          stock_item_id: p.stockId,
          title: p.name,
          amount,
          unit,
          grams: amount,
          nutrition: scaleNutrition(p.nutrition, amount),
          eaten_at: at.toISOString(),
        });
      }
    }
  }
  check(await admin.from('meals').insert(meals), 'insert meals');
  check(await admin.from('food_logs').insert(logs), 'insert food logs');
  console.log(`Logged ${meals.length} meals (${logs.length} entries) over the last 7 days.`);

  // --- demo receipts --------------------------------------------------------------------------
  async function receipt(daysAgo, hour, lines) {
    const at = new Date(now);
    at.setDate(at.getDate() - daysAgo);
    at.setHours(hour, 42, 0, 0);
    const rows = lines.map(([key, qty], i) => {
      const p = byKey[key];
      return {
        raw_text: p.receipt_name,
        product_id: p.row.id,
        quantity: qty,
        unit_price_cents: p.price,
        line_total_cents: p.price * qty,
        confidence: 1,
        needs_review: false,
        sort_order: i,
        location_id: placeId(p.place),
      };
    });
    const total = rows.reduce((s, r) => s + r.line_total_cents, 0);
    const id = randomUUID();
    const text = [
      'PIXEL MARKT (DEMO)',
      ...rows.map((r) => `${r.raw_text}  ${(r.line_total_cents / 100).toFixed(2)}`),
      `SUMME EUR ${(total / 100).toFixed(2)}`,
    ].join('\n');
    check(
      await admin.from('receipts').insert({
        id,
        user_id: userId,
        retailer: 'Pixel Markt (DEMO)',
        purchased_at: at.toISOString().slice(0, 10),
        total_cents: total,
        parse_state: 'confirmed',
        confirmed_at: at.toISOString(),
        raw_text: text,
      }),
      'insert receipt',
    );
    check(
      await admin
        .from('receipt_lines')
        .insert(rows.map((r) => ({ ...r, user_id: userId, receipt_id: id }))),
      'insert receipt lines',
    );
    return total;
  }
  const t1 = await receipt(9, 18, [
    ['bread', 1],
    ['eggs', 1],
    ['bananas', 1],
    ['veg', 2],
    ['tp', 1],
    ['toothpaste', 1],
    ['peanut', 1],
  ]);
  const t2 = await receipt(3, 17, [
    ['oats', 1],
    ['milk', 2],
    ['spaghetti', 2],
    ['sauce', 1],
    ['yogurt', 1],
    ['gouda', 1],
    ['juice', 2],
    ['dishsoap', 1],
  ]);
  console.log(`Added 2 demo receipts (${(t1 / 100).toFixed(2)} and ${(t2 / 100).toFixed(2)} EUR).`);

  // --- shopping list and settings -------------------------------------------------------------
  const listId = randomUUID();
  check(
    await admin.from('shopping_lists').insert({
      id: listId,
      user_id: userId,
      title: 'Weekly shop (Demo)',
      state: 'open',
    }),
    'insert list',
  );
  check(
    await admin.from('shopping_list_items').insert([
      {
        user_id: userId,
        list_id: listId,
        product_id: byKey.milk.row.id,
        quantity: 2,
        sort_order: 0,
      },
      {
        user_id: userId,
        list_id: listId,
        product_id: byKey.eggs.row.id,
        quantity: 1,
        sort_order: 1,
      },
      {
        user_id: userId,
        list_id: listId,
        product_id: byKey.dishsoap.row.id,
        quantity: 1,
        sort_order: 2,
      },
      { user_id: userId, list_id: listId, free_text: 'Coffee beans', quantity: 1, sort_order: 3 },
    ]),
    'insert list items',
  );
  check(
    await admin
      .from('household_settings')
      .update({ nutrition_targets: EU_REFERENCE_INTAKES })
      .eq('user_id', userId),
    'set nutrition targets',
  );
  console.log('Added a demo shopping list and the EU reference intakes as nutrition targets.');

  // --- check by signing in as the user ----------------------------------------------------------
  const publicKey = target === 'local' ? null : process.env.SUPABASE_PUBLISHABLE_KEY;
  if (target === 'local' || publicKey) {
    const key =
      publicKey ??
      JSON.parse(execSync('npx supabase status -o json', { cwd: root, encoding: 'utf8' }))
        .PUBLISHABLE_KEY;
    const user = createClient(url, key, { auth: { persistSession: false } });
    check(await user.auth.signInWithPassword({ email, password }), 'sign in as the demo user');
    const counts = {};
    for (const table of ['products', 'stock_items', 'meals', 'food_logs', 'receipts']) {
      const r = await user.from(table).select('id', { count: 'exact', head: true });
      counts[table] = r.count;
    }
    const low = check(
      await user.from('stock_items').select('state').neq('state', 'in_stock'),
      'read stock states',
    );
    console.log('Signed in as the demo user and read back:', JSON.stringify(counts));
    console.log(`Stock items low or out: ${low.length} (low or out on purpose).`);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
