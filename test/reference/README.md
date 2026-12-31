# Reference output from the C# code

The files in `../fixtures` were recorded by running the C# sources in commit e1e0de6, so that the tests can tell whether the TypeScript code still does the same. They don't need to be regenerated unless a test is added.

`prepare.py` takes the C# sources from the git history, with the changes needed for a repeatable comparison:

- The random number generators, seeded with the time, get a fixed seed.
- `float` becomes `double`, which is what JavaScript uses.
- The image isn't resized, as GDI+ and browsers use different filters. The recorded images are the input after resizing.
- It takes only the methods that draw the dots, convert the image to the color basis and save the XML from `Form1.cs`, and removes what belongs to its window.

To record the files again, with [Mono](https://www.mono-project.com/) (`mono-mcs`, `libmono-cil-dev` and `libgdiplus` in Debian and Ubuntu):

```sh
python3 prepare.py
mcs -r:System.Drawing -r:System.Xml -out:reference.exe Harness.cs double/*.cs
cd ../fixtures
run="mono ../reference/reference.exe"
$run portrait.ppm harddisk cmyk 2000 2.4 - harddisk_cmyk
$run landscape.ppm harddisk rgb 900 2.2 - harddisk_rgb
$run portrait.ppm harddisk cmyk 700 2 0.2,0.1,0.5,0.6 harddisk_crop
$run portrait.ppm uniform cmyk 2500 1.5 - uniform_cmyk
$run landscape.ppm uniform rgb 600 1.5 0.2,0.1,0.5,0.6 uniform_rgb_crop
```

Each run writes the samples as text, two drawings of them, the input converted to the color basis, and an XML file with the first three samples. Only the files that the tests read are kept.

## Fixed bugs

This branch fixes bugs that the C# code has, so it no longer places the same samples. The tests compare them with the `fixed_*.txt` files, which were recorded from the TypeScript code and updated with each fix. The rest are still compared with the C# code.
