// `npm run seed:super-admin -w api` (after build): creates the first Super Admin, interactively (ADR-006 §8).
// Values are typed at the prompt, never passed as arguments or read from files, so they are not left in
// shell history or committed anywhere.
import { BootstrapRefused, createFirstSuperAdmin } from "./super-admin.js";
import { openCliDatabase, prompt, promptHidden, runCli } from "./cli-support.js";

await runCli(async () => {
  if (!process.stdin.isTTY) {
    throw new Error("seed:super-admin must be run in an interactive terminal.");
  }
  const prisma = openCliDatabase();
  try {
    process.stdout.write(
      "Create the first Super Admin. MFA (an authenticator app) is set up at the first sign-in.\n",
    );
    const email = await prompt("E-mail: ");
    const fullName = await prompt("Full name: ");
    const password = await promptHidden("Password (at least 12 characters): ");
    const again = await promptHidden("Repeat the password: ");
    if (password !== again) throw new BootstrapRefused("The passwords do not match. Nothing was created.");
    const created = await createFirstSuperAdmin(prisma, { email, fullName, password });
    process.stdout.write(`Super Admin created for ${created.email}. Sign in to admin-web to set up MFA.\n`);
  } finally {
    await prisma.$disconnect();
  }
});
