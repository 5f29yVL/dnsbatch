# dnsbatch

Batch DNS resolver for A and CNAME records. It reads one domain per line, skips blank lines and `#` comments, and prints a CSV report to stdout.

```sh
node --experimental-strip-types src/cli.ts domains.txt --types A,CNAME --out dns.csv
```

The CSV columns are `domain,type,value,status,detail`.

Exit code is 1 when any lookup fails and 2 for bad input. Run the tests with `npm test`.
