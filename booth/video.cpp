#include <algorithm>
#include <cairo.h>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <fstream>
#include <json-c/json.h>
#include <map>
#include <memory>
#include <stdexcept>
#include <string>
#include <vector>
extern "C" {
#include <libswscale/swscale.h>
#include <x264.h>
}
using namespace std;
constexpr int resolution = 2, width = 1920 * resolution, height = 1080 * resolution, fps = 25;
constexpr double tau = 6.28318530718, scale = .78;
constexpr unsigned ice = 0x44caff, fire = 0xff9949, white = 0xf4f8fc, gray = 0xa3afbf,
                   ink = 0x080c11;
constexpr double panelX[3] = {24, 598, 1330};
constexpr double top = 213;
using Json = json_object *;
using Document = unique_ptr<json_object, decltype(&json_object_put)>;
Json field(Json obj, const string &key) {
  Json value = nullptr;
  if (!json_object_object_get_ex(obj, key.c_str(), &value))
    throw runtime_error("Missing field: " + key);
  return value;
}
double number(Json obj, const string &key) {
  return json_object_get_double(field(obj, key));
}
string text(Json obj, const string &key) {
  return json_object_get_string(field(obj, key));
}
string tempo(double bpm) {
  char label[32];
  snprintf(label, sizeof(label), "%.1f", bpm);
  return label;
}
map<string, vector<unsigned char>> envelopes;
const vector<unsigned char> &envelope(const string &file) {
  auto [entry, inserted] = envelopes.try_emplace(file);
  if (inserted && !file.empty()) {
    ifstream input(file + ".wave", ios::binary);
    if (!input)
      throw runtime_error("Missing waveform: " + file);
    entry->second.assign(istreambuf_iterator<char>(input), {});
  }
  return entry->second;
}
double duration;
vector<double> markers;
cairo_t *ctx;
cairo_surface_t *background, *mixer, *deck, *canvas;
void color(unsigned c, double alpha = 1) {
  cairo_set_source_rgba(ctx, (c >> 16) / 255., ((c >> 8) & 255) / 255., (c & 255) / 255., alpha);
}
void rect(double x, double y, double w, double h, unsigned c, double a = 1) {
  color(c, a);
  cairo_rectangle(ctx, x, y, w, h);
  cairo_fill(ctx);
}
void disk(double x, double y, double r, unsigned c, double a = 1) {
  color(c, a);
  cairo_arc(ctx, x, y, r, 0, tau);
  cairo_fill(ctx);
}
void arc(double x, double y, double r, double from, double to, double pen, unsigned c,
         double a = 1) {
  color(c, a);
  cairo_set_line_width(ctx, pen);
  cairo_arc(ctx, x, y, r, from, to);
  cairo_stroke(ctx);
}
void label(string s, double x, double y, double size, unsigned c, double maxwidth = 1000,
           bool mono = false, bool bold = true) {
  cairo_save(ctx);
  cairo_select_font_face(ctx, mono ? "JetBrainsMono Nerd Font" : "Liberation Sans",
                         CAIRO_FONT_SLANT_NORMAL,
                         bold ? CAIRO_FONT_WEIGHT_BOLD : CAIRO_FONT_WEIGHT_NORMAL);
  cairo_set_font_size(ctx, size);
  cairo_text_extents_t ext;
  cairo_text_extents(ctx, s.c_str(), &ext);
  cairo_translate(ctx, x, y);
  if (ext.x_advance > maxwidth)
    cairo_scale(ctx, maxwidth / ext.x_advance, 1);
  color(c);
  cairo_move_to(ctx, 0, 0);
  cairo_show_text(ctx, s.c_str());
  cairo_new_path(ctx);
  cairo_restore(ctx);
}
string clockText(double t, bool hundredths = false) {
  char str[32];
  int i = max(0, (int)floor(t * 100 + .00001));
  snprintf(str, sizeof(str), hundredths ? "%02d:%02d.%02d" : "%02d:%02d", i / 6000, i / 100 % 60,
           i % 100);
  return str;
}
void device(int i) {
  cairo_save(ctx);
  cairo_translate(ctx, panelX[i], top);
  cairo_scale(ctx, scale, scale);
  cairo_translate(ctx, -50, -50);
}
void panel(int i) {
  // The full-size photographs are cropped and resampled once at output resolution.
  cairo_save(ctx);
  cairo_translate(ctx, panelX[i], top);
  cairo_scale(ctx, 1. / resolution, 1. / resolution);
  cairo_set_source_surface(ctx, i == 1 ? mixer : deck, 0, 0);
  cairo_rectangle(ctx, 0, 0, i == 1 ? 1462 : 1133, 1560);
  cairo_fill(ctx);
  cairo_restore(ctx);
}
// Work in the photograph's pixel coordinates so the printed markings stay fixed.
void mixerPhoto() {
  cairo_save(ctx);
  cairo_translate(ctx, panelX[1], top);
  cairo_scale(ctx, 1. / resolution, 1. / resolution);
}
void turn(double x, double y, double radius, double degrees) {
  if (fabs(degrees) < .01)
    return;
  cairo_save(ctx);
  cairo_translate(ctx, x, y);
  cairo_rotate(ctx, degrees * tau / 360.);
  cairo_set_source_surface(ctx, mixer, -x, -y);
  cairo_arc(ctx, 0, 0, radius, 0, tau);
  cairo_fill(ctx);
  cairo_restore(ctx);
}
constexpr double channels[] = {299, 432.5, 566.5, 700, 833.5, 967};
constexpr double meters[] = {243, 376.5, 510.5, 644, 777.5, 911, 1076.5, 1126.5};
void fader(double x, double fraction) {
  // Slide the photographed cap along the original scale from 0 to 10.
  double offset = (.5 - fraction) * 147;
  cairo_set_source_surface(ctx, mixer, 0, offset);
  cairo_rectangle(ctx, x - 34, 1180 + offset, 68, 31);
  cairo_fill(ctx);
}
void prepareMixer() {
  mixerPhoto();
  for (double x : channels) {
    // Reconstruct the short piece of rail hidden under the cap at position 5.
    cairo_set_source_surface(ctx, mixer, 0, 44);
    cairo_rectangle(ctx, x - 35, 1179, 70, 34);
    cairo_fill(ctx);
    disk(x - 31, 1024, 17, 0x040505, .65);
    disk(x + 31, 1031, 7, 0x050506, .85);
    arc(x, 851, 15, 0, tau, 4, 0x110b0a, .84);
    for (int i = 0; i < 15; i++)
      disk(x - 56, 342.5 + i * 21.7, 5.6, 0x16171a, .94);
  }
  for (double x : {meters[6], meters[7]})
    for (int i = 0; i < 15; i++)
      disk(x, 342.5 + i * 21.7, 5.6, 0x16171a, .94);
  rect(1083, 287, 36, 13, 0x111113, .85);
  arc(1101, 851, 15, 0, tau, 4, 0x110b0a, .84);
  // Continue the crossfader rail through the cap's neutral position.
  cairo_set_source_surface(ctx, mixer, 50, 0);
  cairo_rectangle(ctx, 612, 1448, 41, 85);
  cairo_fill(ctx);
  arc(1295, 1468, 23, 0, tau, 4, 0x120c0a, .93);
  cairo_restore(ctx);
}
void base(const string &title) {
  background = cairo_image_surface_create(CAIRO_FORMAT_RGB24, width, height);
  ctx = cairo_create(background);
  cairo_scale(ctx, resolution, resolution);
  rect(0, 0, width, height, ink);
  rect(0, 198, width, 810, 0x040508);
  rect(28, 99, 1864, 1, 0x2a343e);
  for (int i = 0; i < 3; i++)
    panel(i);
  prepareMixer();
  for (int i = 0; i < 2; i++) {
    unsigned col = i ? fire : ice;
    int y = i * 96;
    rect(30, 26 + y, 5, 51, col);
    label(i ? "B" : "A", 53, 66 + y, 38, col);
    rect(95, 29 + y, 1, 45, 0x475161);
    device(i * 2);
    disk(413, 735, 77, 0x090d11);
    disk(110, 988, 41, 0x17181a, .6);
    for (int j = 0; j < 8; j++)
      rect(159 + j * 66, 434, 47, 3, j == 0 ? col : 0x44464b);
    cairo_restore(ctx);
  }
  rect(0, 1008, 1920, 1, 0x30363c);
  label(title, 32, 1055, 26, white, 279);
  rect(325, 1031, 2, 25, 0x394552);
  label("/  " + clockText(duration), 1758, 1053, 24, gray, 136, true);
  cairo_destroy(ctx);
}
void wave(Json track, double pos, int x, int y, int w, int half, unsigned col,
          bool overview = false) {
  const string file = text(track, "file");
  const auto &data = envelope(file);
  const double length = number(track, "length");
  const double beat = 60. / number(track, "bpm");
  const double seconds = overview ? length : beat * 16;
  const double start = overview ? 0 : pos - seconds * .375;
  double cursor = overview ? pos / seconds : .375;
  rect(x, y - half, w, 2 * half, 0x0c131d);
  if (!overview) {
    for (int j = int(floor(start / beat)); j * beat < start + seconds; j++) {
      if (j < 0 || j * beat > length)
        continue;
      double offset = (j * beat - start) / seconds * w;
      if (offset < 0)
        continue;
      int k = x + round(offset);
      rect(k, y - half, 1, 2 * half, 0x8eabc0, j % 4 == 0 ? .48 : .18);
      if (j % 4 == 0)
        rect(k - 1, y - half, 3, 7, white);
    }
  }
  int step = w > 600 ? 3 : 2;
  cairo_set_antialias(ctx, CAIRO_ANTIALIAS_NONE);
  for (int i = 0; i < w; i += step) {
    int a = floor((start + seconds * i / w) * 210);
    int b = max(a + 1, int((start + seconds * (i + step) / w) * 210));
    int peak = 0, transient = 0;
    for (int k = max(0, a); k < b && 2 * k + 1 < int(data.size()); k++) {
      peak = max(peak, int(data[2 * k]));
      transient = max(transient, int(data[2 * k + 1]));
    }
    if (!peak)
      continue;
    int h = max(1, int((peak / 255.) * (half - 2)));
    double brightness = i < w * cursor ? .50 : 1;
    rect(x + i, y - h, step, 2 * h, col, brightness);
    int inner = int(h * (.16 + .74 * transient / 255.));
    rect(x + i, y - inner, step, 2 * inner, white, brightness * .82);
  }
  cairo_set_antialias(ctx, CAIRO_ANTIALIAS_DEFAULT);
  int line = x + round(cursor * w);
  rect(line - 1, y - half, 3, 2 * half, white);
}
void drawDeck(int i, Json track) {
  const string title = text(track, "title"), note = text(track, "note"),
               status = text(track, "status");
  const double pos = number(track, "position"), length = number(track, "length");
  const bool playing = status == "PLAY";
  unsigned col = i ? fire : ice;
  const int y = i * 96;
  label(title, 114, 49 + y, 31, white, 307);
  label(note, 115, 77 + y, 21, gray, 301, false, false);
  wave(track, pos, 445, 52 + y, 1056, 39, col);
  label(clockText(pos, true), 1530, 58 + y, 34, playing ? white : gray, 189, true);
  label(status, 1736, 56 + y, 23, playing ? col : gray, 80, true);
  label("CH " + to_string(int(number(track, "channel"))), 1821, 56 + y, 19, gray, 74, true);
  rect(1533, 72 + y, 355, 5, 0x28313b);
  rect(1533, 72 + y, 355 * number(track, "fader"), 5, col);
  device(i * 2);
  rect(192, 121, 443, 253, 0x070b10);
  label(title, 204, 154, 26, white, 328);
  label(status, 553, 153, 22, col, 75, true);
  wave(track, pos, 196, 217, 435, 51, col);
  label(clockText(pos, true), 205, 308, 35, white, 207, true);
  label(tempo(number(track, "bpm")), 480, 308, 33, col, 112, true);
  label("BPM", 590, 307, 16, gray);
  label(note, 205, 335, 19, gray, 405);
  wave(track, pos, 196, 354, 435, 14, col, true);
  disk(413, 735, 75, 0x0b0f14);
  arc(413, 735, 68, 0, tau, 4, 0x303740);
  arc(413, 735, 68, -tau / 4, -tau / 4 + tau * pos / length, 4, col);
  double rotation = pos * 200 * tau / 360;
  arc(413, 735, 57, rotation, rotation + .48, 7, playing ? white : gray);
  label(i ? "B" : "A", 401, 739, 35, col);
  label(clockText(pos), 381, 767, 21, white, 70, true);
  arc(110, 988, 36, 0, tau, 4, playing ? 0x65ff96 : 0x393e3d);
  arc(110, 887, 36, 0, tau, 4, playing ? 0x735328 : fire);
  cairo_restore(ctx);
}
double gainAngle(double db, double boost) {
  if (db >= 0)
    return 148 * db / boost;
  return db <= -90 ? -148 : 148 * (pow(10., db / 20) - 1);
}
void mix(Json frame) {
  Json state = field(frame, "state");
  auto control = [&](const string &key) { return number(state, key); };
  const int target = control("target");
  const bool fx = control("fx");
  mixerPhoto();
  for (int i = 0; i < 6; i++) {
    const string prefix = "ch" + to_string(i + 1) + ".";
    auto lane = [&](const string &key) { return control(prefix + key); };
    const double x = channels[i];
    turn(x, 146, 21, (lane("input") - 3) * 30);
    turn(x - 27.5, 230, 23, gainAngle(lane("trim"), 9));
    turn(x + 35, 270, 18, lane("comp") * 296);
    turn(x, 340, 26, gainAngle(lane("high"), 6));
    for (auto [key, y] : {pair{"hiMid", 442}, pair{"loMid", 543}}) {
      const double db = lane(key);
      turn(x, y, 26, db * 148 / (db < 0 ? 26 : 6));
    }
    turn(x, 645, 26, gainAngle(lane("low"), 6));
    turn(x, 764, 26, lane("filter") * 296);
    turn(x, 939, 26, lane("send") * 296);
    if (lane("cueA")) {
      cairo_set_source_surface(ctx, mixer, 0, 0);
      cairo_arc(ctx, x - 31, 1024, 18, 0, tau);
      cairo_fill(ctx);
    }
    if (lane("cueB"))
      disk(x + 31, 1031, 6, fire);
    if (target == i + 1)
      arc(x, 851, 15, 0, tau, 3, 0xff3926);
    fader(x, lane("fader"));
    if (lane("assign") != 1) {
      rect(x - 19, 1359, 38, 23, 0x080809);
      double offset = 12 * (lane("assign") - 1);
      cairo_set_source_surface(ctx, mixer, offset, 0);
      cairo_rectangle(ctx, x - 7 + offset, 1359, 14, 23);
      cairo_fill(ctx);
    }
  }
  double offset = control("cross") * 74;
  cairo_set_source_surface(ctx, mixer, offset, 0);
  cairo_rectangle(ctx, 612 + offset, 1448, 41, 85);
  cairo_fill(ctx);
  for (int i = 0; i < 8; i++) {
    double peak = json_object_get_double(json_object_array_get_idx(field(frame, "peaks"), i));
    int lights = clamp(int(floor((20 * log10(max(peak, 1e-8)) + 45) / 3)) + 1, 0, 15);
    for (int k = 0; k < lights; k++) {
      unsigned c = k >= 13 ? 0xff5135 : k >= 10 ? white : 0xffae25;
      double y = 342.5 + (14 - k) * 21.7;
      disk(meters[i], y, 8, c, .16);
      disk(meters[i], y, 4.7, c);
    }
  }
  double master = control("master");
  turn(1101, 230, 28, master > 0 ? 89 * master / 5 : 207 * (pow(10., master / 20) - 1));
  if (control("filter"))
    arc(control("filter") == 1 ? 70 : 167, 666, 21, 0, tau, 3, fire);
  int send = control("send");
  if (send)
    arc(send % 2 ? 52 : 118, send <= 2 ? 851 : 931, 21, 0, tau, 3, fire);
  turn(118, 764, 26, 296 * (control("resonance") - .5));
  turn(67, 1079, 26, 296 * (control("size") - .5));
  turn(169, 1079, 26, 296 * (control("sendTime") - .5));
  turn(67, 1181, 26, 296 * (control("tone") - .5));
  turn(169, 1181, 26, 296 * (control("returnLevel") - .5));
  turn(1295, 1143, 29, -126 + 21 * control("effect"));
  turn(1295, 1356, 26, 296 * (control("depth") - .5));
  if (!target)
    arc(1101, 851, 15, 0, tau, 3, 0xff3926);
  cairo_restore(ctx);
  device(1);
  rect(806, 510, 147, 114, ink);
  label(text(frame, "effect"), 815, 535, 19, fx ? fire : white, 90);
  label(text(frame, "beat"), 911, 535, 16, fire, 37);
  label(tempo(number(frame, "bpm")), 819, 570, 29, white, 86, true);
  label("BPM", 910, 570, 13, gray);
  label(text(frame, "target"), 819, 596, 16, fire, 53);
  label(text(frame, "time"), 878, 596, 15, white, 65);
  for (int n = 0; n < 15; n++)
    rect(820 + 8 * n, 605, 6, 14, fx ? ice : 0x253d58);
  if (fx)
    arc(880, 991, 15, 0, tau, 2.5, ice);
  cairo_restore(ctx);
}
void render(int f, Json frame) {
  cairo_save(ctx);
  cairo_identity_matrix(ctx);
  cairo_set_source_surface(ctx, background, 0, 0);
  cairo_paint(ctx);
  cairo_restore(ctx);
  for (int i = 0; i < 2; i++)
    drawDeck(i, json_object_array_get_idx(field(frame, "decks"), i));
  mix(frame);
  double t = double(f) / fps;
  label(tempo(number(frame, "bpm")) + " BPM", 340, 1052, 21, gray, 125, true);
  rect(480, 1041, 1117, 5, 0x2c3541);
  rect(480, 1041, 1117 * t / duration, 5, ice);
  for (double marker : markers)
    rect(480 + round(marker * 1117 / duration), 1038, 2, 11, gray);
  disk(480 + 1117 * t / duration, 1043, 6, white);
  label(clockText(t), 1632, 1054, 31, white, 110, true);
  cairo_surface_flush(canvas);
}
void movie(int start, int count, const char *dest) {
  auto sws = sws_getContext(width, height, AV_PIX_FMT_BGRA, width, height, AV_PIX_FMT_YUV420P,
                            SWS_FAST_BILINEAR, nullptr, nullptr, nullptr);
  if (!sws)
    throw runtime_error("Color conversion unavailable");
  auto matrix = sws_getCoefficients(SWS_CS_ITU709);
  sws_setColorspaceDetails(sws, matrix, 1, matrix, 0, 0, 65536, 65536);
  x264_param_t param;
  x264_param_default_preset(&param, "veryfast", nullptr);
  param.i_width = width;
  param.i_height = height;
  param.i_fps_num = fps;
  param.i_fps_den = 1;
  param.i_timebase_num = 1;
  param.i_timebase_den = fps;
  param.b_vfr_input = 0;
  param.i_threads = 3;
  param.i_bframe = 0;
  param.i_keyint_max = 125;
  param.rc.i_rc_method = X264_RC_CRF;
  param.rc.f_rf_constant = 15;
  param.vui.i_colorprim = 1;
  param.vui.i_transfer = 1;
  param.vui.i_colmatrix = 1;
  auto enc = x264_encoder_open(&param);
  if (!enc)
    exit(2);
  x264_picture_t pic, out;
  if (x264_picture_alloc(&pic, X264_CSP_I420, width, height) < 0)
    exit(2);
  FILE *file = fopen(dest, "wb");
  if (!file)
    exit(2);
  auto encode = [&](x264_picture_t *p) {
    x264_nal_t *nal;
    int packets;
    int n = x264_encoder_encode(enc, &nal, &packets, p, &out);
    if (n < 0 || (n > 0 && fwrite(nal[0].p_payload, 1, n, file) != size_t(n)))
      exit(2);
  };
  uint8_t *src = cairo_image_surface_get_data(canvas);
  int stride = cairo_image_surface_get_stride(canvas);
  ifstream input(to_string(start) + ".jsonl");
  string line;
  for (int n = 0; n < count; n++) {
    if (!getline(input, line))
      throw runtime_error("Missing video frame");
    Document frame(json_tokener_parse(line.c_str()), json_object_put);
    if (!frame)
      throw runtime_error("Invalid video frame");
    render(n + start, frame.get());
    if (cairo_status(ctx) != CAIRO_STATUS_SUCCESS)
      throw runtime_error(cairo_status_to_string(cairo_status(ctx)));
    sws_scale(sws, &src, &stride, 0, height, pic.img.plane, pic.img.i_stride);
    pic.i_pts = n;
    encode(&pic);
    if (n % 1500 == 0)
      fprintf(stderr, "%d / %d\n", n, count);
  }
  while (x264_encoder_delayed_frames(enc))
    encode(nullptr);
  x264_encoder_close(enc);
  x264_picture_clean(&pic);
  sws_freeContext(sws);
  if (fclose(file) != 0)
    exit(2);
}
int main(int argc, char **argv) try {
  if (argc != 4)
    throw runtime_error("Expected start, frame count and output");
  Document metadata(json_object_from_file("session.json"), json_object_put);
  if (!metadata || number(metadata.get(), "fps") != fps)
    throw runtime_error("Invalid video metadata");
  duration = number(metadata.get(), "duration");
  Json starts = field(metadata.get(), "starts");
  for (size_t i = 0; i < json_object_array_length(starts); i++)
    markers.push_back(json_object_get_double(json_object_array_get_idx(starts, i)));
  mixer = cairo_image_surface_create_from_png("mixer-4k.png");
  deck = cairo_image_surface_create_from_png("deck-4k.png");
  if (cairo_image_surface_get_width(mixer) != 1462 || cairo_image_surface_get_width(deck) != 1133 ||
      cairo_image_surface_get_height(mixer) != 1560 ||
      cairo_image_surface_get_height(deck) != 1560) {
    fprintf(stderr, "Missing or invalid 4K panel images\n");
    return 1;
  }
  base(text(metadata.get(), "title"));
  canvas = cairo_image_surface_create(CAIRO_FORMAT_RGB24, width, height);
  ctx = cairo_create(canvas);
  cairo_scale(ctx, resolution, resolution);
  movie(stoi(argv[1]), stoi(argv[2]), argv[3]);
  cairo_destroy(ctx);
  for (auto surface : {background, mixer, deck, canvas})
    cairo_surface_destroy(surface);
  return 0;
} catch (const exception &error) {
  fprintf(stderr, "%s\n", error.what());
  return 1;
}
