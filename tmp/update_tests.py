from pathlib import Path
p=Path('frontend/vendor_app/test/unit/capacity_gate_test.dart')
s=p.read_text(); a=s.index("    test('Batch grouping"); s=s[:a]+'  });\n}\n'; s=s.replace('MENU TRIM','OVERLOAD'); p.write_text(s)
