using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Xml.Serialization;
using MultiClassBlueNoise;

public struct RectangleD {
	public double X, Y, Width, Height;
	public RectangleD(double x, double y, double width, double height) { X = x; Y = y; Width = width; Height = height; }
	public bool Contains(double x, double y) { return X <= x && x < X + Width && Y <= y && y < Y + Height; }
}

public static class Ppm {
	public static Bitmap Read(string file) {
		var bytes = File.ReadAllBytes(file);
		int p = 0;
		Func<string> token = () => { string s = ""; while (bytes[p] > 32) s += (char)bytes[p++]; p++; return s; };
		token();
		int w = int.Parse(token()), h = int.Parse(token());
		token();
		var bmp = new Bitmap(w, h);
		for (int j = 0; j < h; j++) for (int i = 0; i < w; i++, p += 3) bmp.SetPixel(i, j, Color.FromArgb(bytes[p], bytes[p + 1], bytes[p + 2]));
		return bmp;
	}
	public static void Write(Bitmap bmp, string file) {
		var pixels = new List<byte>();
		for (int j = 0; j < bmp.Height; j++) for (int i = 0; i < bmp.Width; i++) { var c = bmp.GetPixel(i, j); pixels.Add(c.R); pixels.Add(c.G); pixels.Add(c.B); }
		using (var f = File.Create(file)) {
			var header = System.Text.Encoding.ASCII.GetBytes("P6\n" + bmp.Width + " " + bmp.Height + "\n255\n");
			f.Write(header, 0, header.Length);
			f.Write(pixels.ToArray(), 0, pixels.Count);
		}
	}
}

// Stand-ins for the controls used by the code taken from Form1.cs
public class ImageList { public Size ImageSize; public List<Bitmap> Images = new List<Bitmap>(); }
public class ListViewItem { public ListViewItem(string text, int image) { } }
public class ListView { public List<ListViewItem> Items = new List<ListViewItem>(); public ImageList LargeImageList; }

namespace MultiClassBlueNoise {
	public partial class Form1 {
		public Stippling stippling;
		public RectangleD previewWindow = new RectangleD(0, 0, 1, 1);
		public ListView inputColorBasisList = new ListView();
	}
}

class Harness {
	static readonly Dictionary<string, Color[]> Bases = new Dictionary<string, Color[]> {
		{ "rgb", new[] { Color.Red, Color.Lime, Color.Blue } },
		{ "cmyk", new[] { Color.Cyan, Color.Magenta, Color.Yellow, Color.Black } },
	};

	// image, method, basis, samples, spacing, crop region ("-" or x,y,width,height), output name
	static void Main(string[] a) {
		CultureInfo.CurrentCulture = CultureInfo.InvariantCulture;
		var stippling = a[1] == "uniform" ? (Stippling)new Uniform() : new HardDiskSampling();
		var data = stippling.stipplingData;
		data.colorBasis = Bases[a[2]];
		data.additiveBlending = a[2] != "cmyk";
		data.settings.SourceFile = a[0];
		data.settings.ImageResizingFactor = 1;
		data.settings.TotalSamples = int.Parse(a[3]);
		data.settings.Spacing = double.Parse(a[4]);
		data.settings.dotSizeMultiplier = 1.5;
		if (a[5] != "-") {
			var r = a[5].Split(',').Select(double.Parse).ToArray();
			stippling.cropRegion = new RectangleD(r[0], r[1], r[2], r[3]);
		}
		stippling.StartStippling(new BackgroundWorker());
		File.WriteAllLines(a[6] + ".txt", data.samples.Select(s => s.x.ToString("R") + " " + s.y.ToString("R") + " " + s.c));

		var form = new Form1 { stippling = stippling };
		Ppm.Write(form.UpdatePreview("", 0, 0, null), a[6] + ".ppm");
		form.previewWindow = new RectangleD(0.25, 0.3, 0.4, 0.4);
		Ppm.Write(form.UpdatePreview("", 200, 2, null), a[6] + "_zoom.ppm"); // only the second colour
		form.CreateColorBasisInputThumbnails(true);
		for (int i = 0; i < stippling.NumClasses; i++) Ppm.Write(form.inputColorBasisList.LargeImageList.Images[i], a[6] + "_input" + i + ".ppm");

		data.settings.OutputImageFile = data.settings.OutputDataFile = "";
		data.samples = data.samples.Take(3).ToList();
		var overrides = new XmlAttributeOverrides();
		overrides.Add(typeof(Stippling.StipplingData_t), "colorBasis", new XmlAttributes { XmlIgnore = true });
		var serializer = new XmlSerializer(typeof(Form1.StipplingSerializedData), overrides);
		using (var writer = new StreamWriter(a[6] + ".xml")) serializer.Serialize(writer, new Form1.StipplingSerializedData(ref data));
		Console.WriteLine(string.Join(" ", a));
	}
}
