// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    // scripts/exercise-source holds the exercise libraries' downloaded source
    // (git-ignored, see its README), and .expo Expo's own generated types:
    // neither is this app's code. web/ is the website, linted by its own config.
    ignores: ['dist/*', 'scripts/exercise-source/**', '.expo/**', 'web/**'],
  },
  {
    // A web rule: HTML reads `'` and `"` in text as markup, React Native's
    // <Text> doesn't, so the app's copy keeps its plain apostrophes.
    rules: { 'react/no-unescaped-entities': 'off' },
  },
  {
    // The Edge Functions run on Deno, which finds their packages through its
    // own import map (supabase/functions/*/deno.json), not node_modules.
    files: ['supabase/functions/**'],
    rules: { 'import/no-unresolved': 'off' },
  },
]);
