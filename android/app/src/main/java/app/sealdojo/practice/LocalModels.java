package app.sealdojo.practice;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Rect;
import ai.onnxruntime.OnnxTensor;
import ai.onnxruntime.OrtEnvironment;
import ai.onnxruntime.OrtSession;
import ai.onnxruntime.TensorInfo;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.nio.FloatBuffer;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.Map;

final class LocalModels {
    private static final String[] X_LABELS = {
        "rat","ox","tiger","hare","dragon","snake","horse","ram","monkey","bird","dog","boar"
    };
    private static final String[] V8_LABELS = {
        "monkey","dragon","rat","bird","snake","ox","dog","horse","tiger","boar","ram","hare"
    };
    private final File directory;
    private final Map<String, OrtSession> sessions = new HashMap<>();

    LocalModels(File directory) { this.directory = directory; }

    static boolean valid(String model) { return "yolox".equals(model) || "yolov8".equals(model); }

    private File file(String model) { return new File(directory, model + ".onnx"); }

    boolean hasModel(String model) { return valid(model) && file(model).isFile(); }

    void install(String model, InputStream input) throws Exception {
        if (!valid(model) || input == null) throw new IllegalArgumentException("无法打开模型");
        File temporary = File.createTempFile("model-import-", ".onnx", directory);
        try {
            try (var output = new FileOutputStream(temporary)) {
                byte[] buffer = new byte[65536];
                long total = 0;
                for (int size; (size = input.read(buffer)) != -1;) {
                    total += size;
                    if (total > 64L * 1024 * 1024) throw new IllegalArgumentException("模型文件过大");
                    output.write(buffer, 0, size);
                }
            }
            try (OrtSession checked = open(temporary)) {
                verify(model, checked);
            }
            synchronized (this) {
                Files.move(temporary.toPath(), file(model).toPath(),
                    StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
                OrtSession old = sessions.remove(model);
                if (old != null) old.close();
            }
        } finally {
            Files.deleteIfExists(temporary.toPath());
        }
    }

    private OrtSession open(File model) throws Exception {
        try (var options = new OrtSession.SessionOptions()) {
            options.setIntraOpNumThreads(2);
            return OrtEnvironment.getEnvironment().createSession(model.getAbsolutePath(), options);
        }
    }

    private void verify(String model, OrtSession session) throws Exception {
        boolean x = model.equals("yolox");
        int size = x ? 416 : 640;
        if (session.getNumInputs() != 1 || session.getNumOutputs() != 1) {
            throw new IllegalArgumentException("模型输入输出数量不符");
        }
        long[] input = ((TensorInfo) session.getInputInfo().values().iterator().next().getInfo()).getShape();
        long[] output = ((TensorInfo) session.getOutputInfo().values().iterator().next().getInfo()).getShape();
        if (!Arrays.equals(input, new long[]{1,3,size,size}) ||
            !Arrays.equals(output, x ? new long[]{1,3549,21} : new long[]{1,16,8400})) {
            throw new IllegalArgumentException("模型输入输出尺寸不符");
        }
    }

    synchronized JSONObject predict(String model, byte[] jpeg) throws Exception {
        if (!hasModel(model)) throw new IllegalArgumentException("请先导入模型");
        OrtSession session = sessions.get(model);
        if (session == null) {
            session = open(file(model));
            sessions.put(model, session);
        }
        boolean x = model.equals("yolox");
        int size = x ? 416 : 640;
        Bitmap frame = BitmapFactory.decodeByteArray(jpeg, 0, jpeg.length);
        if (frame == null) throw new IllegalArgumentException("画面解码失败");
        int width = frame.getWidth(), height = frame.getHeight();
        float scale = Math.min((float)size / width, (float)size / height);
        int scaledWidth = Math.max(1, x ? (int)(width * scale) : Math.round(width * scale));
        int scaledHeight = Math.max(1, x ? (int)(height * scale) : Math.round(height * scale));
        int left = x ? 0 : (size - scaledWidth) / 2;
        int top = x ? 0 : (size - scaledHeight) / 2;
        Bitmap padded = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
        int area = size * size;
        int[] pixels = new int[area];
        try {
            Canvas canvas = new Canvas(padded);
            canvas.drawColor(0xff727272);
            canvas.drawBitmap(frame, null, new Rect(left, top, left + scaledWidth, top + scaledHeight),
                new Paint(Paint.FILTER_BITMAP_FLAG));
            padded.getPixels(pixels, 0, size, 0, 0, size, size);
        } finally {
            frame.recycle();
            padded.recycle();
        }
        float[] values = new float[3 * area];
        float divisor = x ? 1f : 255f;
        for (int i = 0; i < area; i++) {
            int pixel = pixels[i];
            values[i] = ((pixel >> (x ? 0 : 16)) & 255) / divisor;
            values[area + i] = ((pixel >> 8) & 255) / divisor;
            values[2 * area + i] = ((pixel >> (x ? 16 : 0)) & 255) / divisor;
        }
        try (OnnxTensor tensor = OnnxTensor.createTensor(OrtEnvironment.getEnvironment(),
                FloatBuffer.wrap(values), new long[]{1,3,size,size});
             OrtSession.Result result = session.run(Collections.singletonMap(session.getInputNames().iterator().next(), tensor))) {
            return decode(((float[][][]) result.get(0).getValue())[0], x, scale, left, top, width, height);
        }
    }

    private JSONObject decode(float[][] output, boolean x, float scale, int left, int top,
            int width, int height) throws Exception {
        int anchors = x ? output.length : output[0].length;
        int classes = x ? output[0].length - 5 : V8_LABELS.length;
        int bestAnchor = 0, bestClass = -1;
        float bestScore = .25f;
        for (int anchor = 0; anchor < anchors; anchor++) {
            for (int category = 0; category < classes; category++) {
                float score = x ? output[anchor][4] * output[anchor][5 + category] : output[4 + category][anchor];
                if (score > bestScore) {
                    bestScore = score;
                    bestClass = category;
                    bestAnchor = anchor;
                }
            }
        }
        String[] labels = x ? X_LABELS : V8_LABELS;
        if (bestClass < 0 || bestClass >= labels.length) return null;
        float cx, cy, w, h;
        if (x) {
            int cell = bestAnchor, stride = 8, grid = 52;
            while (cell >= grid * grid) {
                cell -= grid * grid;
                stride *= 2;
                grid /= 2;
            }
            float[] box = output[bestAnchor];
            cx = (box[0] + cell % grid) * stride;
            cy = (box[1] + cell / grid) * stride;
            w = (float)Math.exp(box[2]) * stride;
            h = (float)Math.exp(box[3]) * stride;
        } else {
            cx = output[0][bestAnchor];
            cy = output[1][bestAnchor];
            w = output[2][bestAnchor];
            h = output[3][bestAnchor];
        }
        JSONArray box = new JSONArray().put(coordinate(cx - w / 2, left, scale, width))
            .put(coordinate(cy - h / 2, top, scale, height))
            .put(coordinate(cx + w / 2, left, scale, width))
            .put(coordinate(cy + h / 2, top, scale, height));
        return new JSONObject().put("sign", labels[bestClass]).put("confidence", bestScore).put("box", box);
    }

    private int coordinate(float value, int padding, float scale, int limit) {
        return Math.max(0, Math.min(limit, Math.round((value - padding) / scale)));
    }
}
