
const js = require("@eslint/js");
const globals = require("globals");

const sharedBrowserGlobals = {
  Storage: "readonly",
  STORAGE_KEYS: "readonly",
  Utils: "readonly",
  Auth: "readonly",
  CourseDetails: "readonly",
  Dashboard: "readonly",
  Distractions: "readonly",
  NotesPage: "readonly",
  PlannerPage: "readonly",
  SmartPlanner: "readonly",
  TasksPage: "readonly",
  Insights: "readonly",
  Goals: "readonly",
  Streaks: "readonly",
  Badges: "readonly",
  Courses: "readonly",
  Groups: "readonly",
  History: "readonly",
  Timer: "readonly",
  App: "readonly"
};

module.exports = [
  {
    ignores: [
      "**/node_modules/**",
      "**/coverage/**",
      "**/Agile/**",
      "server/data/**"
    ]
  },

  {
    files: ["*.js", "cucumber.js"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "commonjs",
      globals: {
        ...globals.node
      }
    },
    rules: {
      ...js.configs.recommended.rules
    }
  },

  {
    files: ["js/**/*.js"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "script",
      globals: {
        ...globals.browser,
        ...globals.es2021,
        ...sharedBrowserGlobals,
        module: "readonly"
      }
    },
    rules: {
      ...js.configs.recommended.rules,
      "no-redeclare": ["error", { builtinGlobals: false }],
      "no-unused-vars": ["error", {
        args: "none",
        caughtErrors: "none",
        varsIgnorePattern: "^(SmartPlanner|TasksPage|Auth|CourseDetails|Dashboard|Distractions|NotesPage|PlannerPage|now|titleEl|isGoalMetYesterday|prevDate|password|passwordHash|passwordSalt|passwordIterations)$"
      }]
    }
  },

  {
    files: ["js/pulse-ai.js"],
    rules: {
      "no-empty": "off",
      "no-misleading-character-class": "off",
      "no-control-regex": "off",
      "no-constant-condition": ["error", { checkLoops: false }]
    }
  },

  {
    files: ["js/supabase.js"],
    languageOptions: {
      sourceType: "module",
      globals: {
        ...globals.browser,
        ...globals.es2021,
        ...sharedBrowserGlobals
      }
    }
  },

  {
    files: ["server/**/*.js"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "commonjs",
      globals: {
        ...globals.node
      }
    },
    rules: {
      ...js.configs.recommended.rules,
      "no-control-regex": "off",
      "no-unused-vars": ["error", {
        args: "none",
        caughtErrors: "none",
        varsIgnorePattern: "^ownerId$"
      }]
    }
  },

  {
    files: ["tests/**/*.js"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "commonjs",
      globals: {
        ...globals.node,
        ...globals.browser,
        ...globals.jest,
        ...sharedBrowserGlobals
      }
    },
    rules: {
      ...js.configs.recommended.rules,
      "no-undef": "error"
    }
  }
];
