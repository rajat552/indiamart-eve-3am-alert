# Contributing to The 3 AM Alert

Thank you for contributing! Please follow these guidelines:

1. Fork the repository and create a feature branch from `main`.
2. Run `npm install --legacy-peer-deps`.
3. Ensure `npm run typecheck`, `npm run lint`, and `npm test` pass before opening a PR.
4. Use [Conventional Commits](https://www.conventionalcommits.org/) for commit messages.
5. Never bypass `evaluateActionSafety` or introduce unapproved production mutations.
