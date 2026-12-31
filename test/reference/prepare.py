import os, re, subprocess
# the last commit with the C# application
COMMIT = 'e1e0de6'

def load(f):
    source = subprocess.run(['git', 'show', f'{COMMIT}:MultiClassBlueNoise/{f}'], capture_output=True, check=True).stdout
    return source.decode('utf-8-sig').replace('\r\n', '\n')

def replace(s, old, new, count=1):
    assert s.count(old) == count, (old, s.count(old))
    return s.replace(old, new)

# 'double' makes the arithmetic the same as JavaScript's
def to_double(s):
    s = s.replace('RectangleF', 'RectangleD')
    s = re.sub(r'\bfloat\b', 'double', s)
    return re.sub(r'\b(\d+(?:\.\d+)?(?:e-?\d+)?)f\b', r'\1', s)

def method(source, start):
    """The text of a method or class: from its signature to the brace that closes it"""
    begin = source.index(start)
    depth, i = 0, source.index('{', begin)
    while True:
        depth += {'{': 1, '}': -1}.get(source[i], 0)
        i += 1
        if depth == 0:
            return source[begin:i]

os.makedirs('double', exist_ok=True)

s = load('Stippling.cs')
s = replace(s, 'using System.Windows.Forms.Design;\n', '')
s = re.sub(r'\[DisplayName\(.*?\)\]\s*(?=public)', '', s, flags=re.S)  # attributes of the property grid
open('double/Stippling.cs', 'w').write(to_double(s))

for f in ('HardDiskSampling.cs', 'Uniform.cs'):
    s = load(f)
    s = replace(s, 'Random rnd = new Random();', 'Random rnd = new Random(1234);')
    s = replace(s, 'new Bitmap(stipplingData.settings.SourceFile)', 'Ppm.Read(stipplingData.settings.SourceFile)')
    # the recorded image is already resized
    s = replace(s, 'Graphics g = Graphics.FromImage(resizedSource);', 'resizedSource = source;')
    s = re.sub(r'g\.DrawImage\(.*\);', '', s)
    open(f'double/{f}', 'w').write(to_double(s))

form = load('Form1.cs')
parts = [method(form, start) for start in (
    'private Bitmap UpdatePreview(',
    'private void CreateColorBasisInputThumbnails(',
    'public class StipplingSerializedData',
)]
usings = ''.join(f'using {n};\n' for n in ('System', 'System.Collections.Generic', 'System.ComponentModel', 'System.Drawing', 'System.Xml.Serialization'))
s = '\n'.join(parts).replace('private Bitmap', 'public Bitmap').replace('private void', 'public void')
open('double/Form1.cs', 'w').write(usings + 'namespace MultiClassBlueNoise { public partial class Form1 {\n' + to_double(s) + '\n} }\n')
