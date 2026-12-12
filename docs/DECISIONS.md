# Engineering Decisions Log

1. **Single Root Agent + Skills instead of Multi-Agent Swarm:**  
   `workflows.md` §6.1 recommends starting with one root agent and load-on-demand skills. Adding separate autonomous subagents for summarization or drafting would add latency and context fragmentation without measurable benefit at 3 AM.
2. **Pure Deterministic Pipeline in `agent/lib/pipeline/`:**  
   Prevents LLM hallucination of timestamps, deduplication counts, chronic-alert history, or severity inputs.
3. **Node 24 + `tsx` for Test Execution:**  
   `eve@1.11.0` requires `node >= 24`. Installing `tsx` as a devDependency allows `node --import tsx --test` to execute `.ts` tests with standard `.js` ESM relative imports cleanly.
4. **Repository Root Resolution in `load-scenario.ts`:**  
   EVE compiles authored modules into `node_modules/.cache/eve/authored-modules/`, so `__dirname`-relative paths break at runtime. Resolving against `process.cwd()` with fallback candidates ensures fixtures load reliably in `eve dev`, `eve start`, and `node --test`.
5. **No Production Mutation Tools Exposed:**  
   Rather than relying on prompt instructions alone, mutation tools are omitted entirely and `agent/agent.ts` + `action-safety.ts` enforce `deny` on any mutation action class.
