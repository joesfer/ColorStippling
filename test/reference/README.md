# Recorded results

The tests compare the results with the files in `../fixtures`, of two kinds:

- `run_*.txt` are the dots that the current code places. They only tell whether a change has altered the results. After changing them on purpose, record them again with `RECORD=1 npm test`, and check in the page that the pictures look right. What the methods promise, such as the distances between dots or how many there are of each colour, has its own tests.
- The rest come from the original C# program: the source images (`portrait.ppm` and `landscape.ppm`), two sets of dots (`harddisk_cmyk.txt` and `harddisk_rgb.txt`) and the drawings, the inputs converted to the color basis and the XML file made from them. The code still draws and saves the same as that program, but it places the dots differently, so those two sets are only used as something to draw.

In the branch `original-2013-behaviour`, all of the files come from the C# program, and the code there places the same dots.

## Recording from the C# program

The C# sources are in commit e1e0de6. `prepare.py` takes the C# sources from the git history, with the changes needed for a repeatable comparison:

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
```

Each run writes the samples as text, two drawings of them, the input converted to the color basis, and an XML file with the first three samples. Only the files that the tests read are kept.
