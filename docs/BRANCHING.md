# How changes move

- `main` is the stable version. GitHub Pages publishes it, so the household uses whatever is on `main`.
- `dev` is where finished work is merged and tried first.
- Work on a change in its own branch made from `dev` (for example `feature/house-map`), then merge it into `dev`.

## Day to day

```
git checkout dev
git pull
git checkout -b feature/what-it-is
# ...make changes, commit...
git checkout dev
git merge feature/what-it-is
git push origin dev
```

Try `dev` locally before promoting: from the project folder run `python -m http.server 8080` and open http://localhost:8080.
Note: it uses the same Firebase database as the live app, so test with care (or use a test household).

## When dev is stable

From the `dev` branch with everything committed, run:

```
.\scripts\promote.ps1
```

It syntax-checks the scripts, saves the current `main` as a tag called `backup/main-DATE-SHA`, merges `dev` into `main` and pushes. The tag is your restore point.

## Going back

```
git checkout main
git reset --hard backup/main-DATE-SHA
git push --force-with-lease origin main
```

See all backups with `git tag --list "backup/*"`.
