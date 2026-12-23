import { createApiKey } from "@/lib/api/keys";
import { getDb } from "@/lib/db";

async function main() {
  const name = process.argv[2];
  if (!name) {
    console.error('Usage: npm run apikey:create -- "Name of the app or person"');
    process.exit(1);
  }
  console.log(`API key for ${name}. It is shown once and can't be recovered:\n`);
  console.log(await createApiKey(await getDb(), name));
}

main().then(
  () => process.exit(0),
  (error) => {
    console.error(error);
    process.exit(1);
  },
);
