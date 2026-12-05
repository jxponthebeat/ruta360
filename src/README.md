Rebuild data from a new guide PDF:
  pdftotext -layout guide.pdf guide.txt
  python3 parse2.py guide.txt      # writes stores_raw.json and checks totals
  python3 build_data.py            # writes ../data/stores.js and ../data/stores.json
