/**
 * Tests for render_review.mjs, the findings-file renderer.
 *
 * Usage:
 *   node --test '.claude/skills/team-pr-review/scripts/*.test.mjs'
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";

import { renderGithub, renderMarkdown } from "./render_review.mjs";
import {
  GUARD,
  QUESTION,
  SCENARIO,
  bodyOnly,
  doc,
  docWith,
  finding,
  important,
  nit,
} from "./findings.fixture.mjs";

const COMMIT = "4f2c9e1a7b3d5f6e8a0c2b4d6f8e0a1c3b5d7f9e";
const LAST_REVIEWED = "9e7d5b3c1a0e8f6d4b2c0a8e6f5d3b7a1e9c2f4a";

const NOTE = "The migration and its rollback both look right.";
const VERDICT =
  "One real problem in the chart query; the well import is clean and " +
  "well tested.";
const LET_GO =
  "The naming nits in the wells module were left out; they are taste.";

function comment(overrides = {}) {
  return {
    path: "lib/app/sites.ex",
    line: 42,
    side: "RIGHT",
    body: `🔴 Do not merge: ${GUARD}\n\n${SCENARIO}`,
    ...overrides,
  };
}

// Splits a markdown report into its `## ` sections, as [heading, content]
// pairs in order; asserts that nothing comes before the first section
function sections(markdown) {
  const [preamble, ...rest] = markdown.split(/^## /m);
  assert.equal(
    preamble,
    "",
    `expected nothing before the first section, got ${JSON.stringify(markdown)}`,
  );

  return rest.map((section) => {
    const [heading, ...content] = section.split("\n");

    return [heading, content.join("\n").trim()];
  });
}

/* One case per GitHub review; lastReviewedSha defaults to null */
const githubCases = [
  // A clean review
  {
    name: "a clean review: the body is the clean verdict",
    doc: docWith(),
    body: "No findings.",
    comments: [],
  },
  {
    name: "a clean review with a note: the note follows on the same line",
    doc: doc({ note: NOTE, findings: [] }),
    body: `No findings. ${NOTE}`,
    comments: [],
  },

  // A clean re-review
  {
    name: "a clean re-review",
    doc: docWith(),
    lastReviewedSha: LAST_REVIEWED,
    body: "Re-review: no new findings.",
    comments: [],
  },
  {
    name: "a clean re-review with earlier_resolved: false",
    doc: doc({ earlier_resolved: false, findings: [] }),
    lastReviewedSha: LAST_REVIEWED,
    body: "Re-review: no new findings.",
    comments: [],
  },
  {
    name: "a clean re-review with earlier_resolved: true",
    doc: doc({ earlier_resolved: true, findings: [] }),
    lastReviewedSha: LAST_REVIEWED,
    body: "Re-review: no new findings. Earlier finding resolved.",
    comments: [],
  },
  {
    name: "a clean re-review with a note: the note is dropped",
    doc: doc({ note: NOTE, findings: [] }),
    lastReviewedSha: LAST_REVIEWED,
    body: "Re-review: no new findings.",
    comments: [],
  },
  {
    name: "a clean re-review with a note and earlier_resolved: true",
    doc: doc({ note: NOTE, earlier_resolved: true, findings: [] }),
    lastReviewedSha: LAST_REVIEWED,
    body: "Re-review: no new findings. Earlier finding resolved.",
    comments: [],
  },

  // Only lastReviewedSha makes a re-review
  {
    name: "earlier_resolved: true, no findings, no lastReviewedSha",
    doc: doc({ earlier_resolved: true, findings: [] }),
    body: "No findings.",
    comments: [],
  },
  {
    name: "earlier_resolved: true, a body nit, no lastReviewedSha",
    doc: doc({ earlier_resolved: true, findings: [nit({ line: 7 })] }),
    body: "- 🟡 `lib/app/sites.ex:7` - Rename this.",
    comments: [],
  },

  // Placement
  {
    name:
      "an important finding: every finding with a line goes inline, " +
      "in severity order, stable within each",
    doc: docWith(
      finding({ line: 11, text: "First question?" }),
      nit({ path: "lib/app/wells.ex", line: 7, text: "Drop the comment." }),
      important(),
      finding({ line: 3, text: "Second question?" }),
      nit({ line: 50, text: "Rename `x` to `well_count`." }),
    ),
    body: "",
    comments: [
      comment(),
      comment({
        path: "lib/app/wells.ex",
        line: 7,
        body: "🟡 Drop the comment.",
      }),
      comment({ line: 50, body: "🟡 Rename `x` to `well_count`." }),
      comment({ line: 11, body: "First question?" }),
      comment({ line: 3, body: "Second question?" }),
    ],
  },
  {
    name: "nits only: every nit goes in the body, none inline",
    doc: docWith(nit({ line: 7 }), nit({ line: 3, text: "Drop the comment." })),
    body:
      "- 🟡 `lib/app/sites.ex:7` - Rename this.\n" +
      "- 🟡 `lib/app/sites.ex:3` - Drop the comment.",
    comments: [],
  },
  {
    name: "questions only: every question goes in the body, unmarked",
    doc: docWith(finding()),
    body: `- \`lib/app/sites.ex:42\` - ${QUESTION}`,
    comments: [],
  },
  {
    name: "an important body finding still puts a nit with a line inline",
    doc: docWith(bodyOnly(important()), nit({ line: 7 })),
    body:
      `- 🔴 \`lib/app/sites.ex\` - Do not merge: ${GUARD}\n` +
      "\n" +
      `  ${SCENARIO}`,
    comments: [comment({ line: 7, body: "🟡 Rename this." })],
  },
  {
    name: "a finding with line: null goes in the body as the bare path",
    doc: docWith(important(), bodyOnly(finding())),
    body: `- \`lib/app/sites.ex\` - ${QUESTION}`,
    comments: [comment()],
  },

  // Inline comment bodies
  {
    name: "a merge-blocking important finding citing a norm",
    doc: docWith(important({ norm_id: "ecto-007" })),
    body: "",
    comments: [
      comment({
        body: `🔴 Do not merge: ${GUARD} (norm ecto-007)\n\n${SCENARIO}`,
      }),
    ],
  },
  {
    name: "an important finding that does not block the merge",
    doc: docWith(important({ merge_blocker: false })),
    body: "",
    comments: [comment({ body: `🔴 ${GUARD}\n\n${SCENARIO}` })],
  },
  {
    name: "a nit citing a norm",
    doc: docWith(important(), nit({ line: 7, norm_id: "elixir-001" })),
    body: "",
    comments: [
      comment(),
      comment({ line: 7, body: "🟡 Rename this. (norm elixir-001)" }),
    ],
  },
  {
    name: "a multi-line text citing a norm: the citation is its own paragraph",
    doc: docWith(
      important({
        text:
          "Guard the empty case, e.g.:\n\n" +
          "```elixir\nif wells == [], do: {:ok, []}\n```",
        norm_id: "ecto-007",
      }),
    ),
    body: "",
    comments: [
      comment({
        body:
          "🔴 Do not merge: Guard the empty case, e.g.:\n" +
          "\n" +
          "```elixir\n" +
          "if wells == [], do: {:ok, []}\n" +
          "```\n" +
          "\n" +
          "(norm ecto-007)\n" +
          "\n" +
          SCENARIO,
      }),
    ],
  },

  // side LEFT and multi-line ranges
  {
    name: "an inline comment on a deleted line",
    doc: docWith(important({ line: 30, side: "LEFT" })),
    body: "",
    comments: [comment({ line: 30, side: "LEFT" })],
  },
  {
    name: "a deleted line in the body",
    doc: docWith(nit({ line: 30, side: "LEFT" })),
    body: "- 🟡 `lib/app/sites.ex:30` (deleted line) - Rename this.",
    comments: [],
  },
  {
    name: "an inline range copies start_line, and sets start_side to side",
    doc: docWith(important({ start_line: 40 })),
    body: "",
    comments: [comment({ start_line: 40, start_side: "RIGHT" })],
  },
  {
    name: "an inline range on deleted lines has start_side LEFT",
    doc: docWith(important({ start_line: 40, side: "LEFT" })),
    body: "",
    comments: [comment({ side: "LEFT", start_line: 40, start_side: "LEFT" })],
  },
  {
    name: "a range in the body is path:start-end",
    doc: docWith(finding({ start_line: 40 })),
    body: `- \`lib/app/sites.ex:40-42\` - ${QUESTION}`,
    comments: [],
  },
  {
    name: "a range on deleted lines in the body is marked as deleted",
    doc: docWith(finding({ start_line: 40, side: "LEFT" })),
    body: `- \`lib/app/sites.ex:40-42\` (deleted line) - ${QUESTION}`,
    comments: [],
  },

  // The review body
  {
    name:
      "body findings come in severity order, stable within each; " +
      "a blank line follows each scenario",
    doc: docWith(
      bodyOnly(finding({ text: "First question?" })),
      bodyOnly(nit({ text: "First nit." })),
      bodyOnly(important({ norm_id: "ecto-007" })),
      bodyOnly(finding({ text: "Second question?" })),
      bodyOnly(important({ merge_blocker: false, text: "Second important." })),
      bodyOnly(nit({ text: "Second nit." })),
    ),
    body:
      "- 🔴 `lib/app/sites.ex` - Do not merge: " +
      `${GUARD} (norm ecto-007)\n` +
      "\n" +
      `  ${SCENARIO}\n` +
      "\n" +
      "- 🔴 `lib/app/sites.ex` - Second important.\n" +
      "\n" +
      `  ${SCENARIO}\n` +
      "\n" +
      "- 🟡 `lib/app/sites.ex` - First nit.\n" +
      "- 🟡 `lib/app/sites.ex` - Second nit.\n" +
      "- `lib/app/sites.ex` - First question?\n" +
      "- `lib/app/sites.ex` - Second question?",
    comments: [],
  },
  {
    name:
      "a multi-line text with its citation and a multi-paragraph scenario " +
      "in the body: every later line is indented to stay inside its item",
    doc: docWith(
      bodyOnly(
        important({
          text:
            "Guard the empty case, e.g.:\n\n" +
            "```elixir\nif wells == [], do: {:ok, []}\n```",
          norm_id: "ecto-007",
          failure_scenario: "A site with no wells.\n\nThe chart query raises.",
        }),
      ),
      bodyOnly(
        nit({
          text:
            "Name this after what it returns; e.g.,\n\n" +
            "```elixir\nwells = Wells.for_site(site)\n```",
        }),
      ),
    ),
    body:
      "- 🔴 `lib/app/sites.ex` - Do not merge: Guard the empty case, e.g.:\n" +
      "\n" +
      "  ```elixir\n" +
      "  if wells == [], do: {:ok, []}\n" +
      "  ```\n" +
      "\n" +
      "  (norm ecto-007)\n" +
      "\n" +
      "  A site with no wells.\n" +
      "\n" +
      "  The chart query raises.\n" +
      "\n" +
      "- 🟡 `lib/app/sites.ex` - Name this after what it returns; e.g.,\n" +
      "\n" +
      "  ```elixir\n" +
      "  wells = Wells.for_site(site)\n" +
      "  ```",
    comments: [],
  },
  {
    name: "the note comes first, then the body findings",
    doc: doc({ note: NOTE, findings: [nit({ line: 7 })] }),
    body: `${NOTE}\n\n- 🟡 \`lib/app/sites.ex:7\` - Rename this.`,
    comments: [],
  },
  {
    name: "a note with every finding inline: the body is the note",
    doc: doc({ note: NOTE, findings: [important()] }),
    body: NOTE,
    comments: [comment()],
  },

  // A re-review with findings
  {
    name: "a re-review opens with Re-review:, a blank line, then the body",
    doc: docWith(nit({ line: 7 })),
    lastReviewedSha: LAST_REVIEWED,
    body: "Re-review:\n\n- 🟡 `lib/app/sites.ex:7` - Rename this.",
    comments: [],
  },
  {
    name: "a re-review with earlier_resolved: the opener says so",
    doc: doc({ earlier_resolved: true, findings: [nit({ line: 7 })] }),
    lastReviewedSha: LAST_REVIEWED,
    body:
      "Re-review: Earlier finding resolved.\n\n" +
      "- 🟡 `lib/app/sites.ex:7` - Rename this.",
    comments: [],
  },
  {
    name: "a re-review with a note: the note follows the opener",
    doc: doc({ note: NOTE, findings: [nit({ line: 7 })] }),
    lastReviewedSha: LAST_REVIEWED,
    body:
      `Re-review:\n\n${NOTE}\n\n` +
      "- 🟡 `lib/app/sites.ex:7` - Rename this.",
    comments: [],
  },
  {
    name: "a re-review with every finding inline and no note: the opener",
    doc: docWith(important()),
    lastReviewedSha: LAST_REVIEWED,
    body: "Re-review:",
    comments: [comment()],
  },
  {
    name: "a re-review with a note and every finding inline: opener, note",
    doc: doc({ note: NOTE, findings: [important()] }),
    lastReviewedSha: LAST_REVIEWED,
    body: `Re-review:\n\n${NOTE}`,
    comments: [comment()],
  },
];

describe("renderGithub renders each review", () => {
  for (const {
    name,
    doc: d,
    lastReviewedSha = null,
    body,
    comments,
  } of githubCases) {
    test(name, () => {
      assert.deepEqual(renderGithub(d, { commitId: COMMIT, lastReviewedSha }), {
        commit_id: COMMIT,
        event: "COMMENT",
        body,
        comments,
      });
    });
  }
});

/* One case per local report; sections are [heading, content] pairs */
const markdownCases = [
  {
    name: "verdict, findings and let_go: three sections, in order",
    doc: doc({
      verdict: VERDICT,
      let_go: LET_GO,
      findings: [
        finding({ line: 7 }),
        nit({ path: "lib/app/wells.ex", line: 12 }),
        important({ norm_id: "ecto-007" }),
      ],
    }),
    sections: [
      ["Verdict", VERDICT],
      [
        "Findings",
        "- 🔴 `lib/app/sites.ex:42` - Do not merge: " +
          `${GUARD} (norm ecto-007)\n` +
          "\n" +
          `  ${SCENARIO}\n` +
          "\n" +
          "- 🟡 `lib/app/wells.ex:12` - Rename this.\n" +
          `- \`lib/app/sites.ex:7\` - ${QUESTION}`,
      ],
      ["What I checked and let go", LET_GO],
    ],
  },
  {
    name: "findings use the body line's location forms",
    doc: docWith(
      bodyOnly(finding()),
      nit({ line: 30, side: "LEFT" }),
      finding({ start_line: 40 }),
    ),
    sections: [
      [
        "Findings",
        "- 🟡 `lib/app/sites.ex:30` (deleted line) - Rename this.\n" +
          `- \`lib/app/sites.ex\` - ${QUESTION}\n` +
          `- \`lib/app/sites.ex:40-42\` - ${QUESTION}`,
      ],
    ],
  },
  {
    name: "no findings: the findings section is omitted",
    doc: doc({ verdict: VERDICT, let_go: LET_GO, findings: [] }),
    sections: [
      ["Verdict", VERDICT],
      ["What I checked and let go", LET_GO],
    ],
  },
  {
    name: "verdict null with a note: the verdict is the note",
    doc: doc({ note: NOTE, findings: [nit({ line: 7 })] }),
    sections: [
      ["Verdict", NOTE],
      ["Findings", "- 🟡 `lib/app/sites.ex:7` - Rename this."],
    ],
  },
  {
    name: "verdict null on a clean review: the verdict is No findings.",
    doc: docWith(),
    sections: [["Verdict", "No findings."]],
  },
  {
    name: "verdict null on a clean review with a note: the clean body",
    doc: doc({ note: NOTE, findings: [] }),
    sections: [["Verdict", `No findings. ${NOTE}`]],
  },
  {
    name: "verdict and note both set: the verdict only",
    doc: doc({ verdict: VERDICT, note: NOTE, findings: [nit({ line: 7 })] }),
    sections: [
      ["Verdict", VERDICT],
      ["Findings", "- 🟡 `lib/app/sites.ex:7` - Rename this."],
    ],
  },
  {
    name: "verdict and note null with findings: the verdict is omitted",
    doc: doc({ let_go: LET_GO, findings: [finding()] }),
    sections: [
      ["Findings", `- \`lib/app/sites.ex:42\` - ${QUESTION}`],
      ["What I checked and let go", LET_GO],
    ],
  },
];

describe("renderMarkdown renders each report", () => {
  for (const { name, doc: d, sections: expected } of markdownCases) {
    test(name, () => {
      assert.deepEqual(sections(renderMarkdown(d)), expected);
    });
  }
});
