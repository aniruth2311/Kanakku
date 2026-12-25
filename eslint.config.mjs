import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: ['dist/**/*', 'node_modules/**/*', 'frontend/**/*', 'backend/**/*', 'tests/**/*', 'database/**/*', 'intelligence/**/*', 'src/**/*', '*.ts', '*.js'],
  },
  firebaseRulesPlugin.configs['flat/recommended'],
];
