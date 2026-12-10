package com.mjttech.posprinter;

import android.Manifest;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothClass;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.content.Context;
import android.graphics.Color;
import android.view.Window;
import android.os.Build;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.util.Base64;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * PosPrinter – the app's own printer plugin for Android.
 *
 * What it adds to the app (the JavaScript side is src/printing/nativePlugin.ts):
 *   listPaired / classicWrite / classicDisconnect – Bluetooth "classic" printers
 *   listUsb / usbWrite                            – USB printers (OTG cable)
 *   tcpWrite                                      – WiFi / network printers (port 9100)
 *   printHtml                                     – Android's own print screen
 *
 * All printer data arrives as base64 text and is sent as raw bytes (ESC/POS).
 * Slow work runs on one background thread, one job at a time, so two prints
 * never mix their bytes.
 */
@CapacitorPlugin(
    name = "PosPrinter",
    permissions = {
        // Android 12+ asks for "Nearby devices" before we may talk to paired printers.
        @Permission(strings = { Manifest.permission.BLUETOOTH_CONNECT }, alias = "bluetooth")
    }
)
public class PosPrinterPlugin extends Plugin {

    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final ClassicPrinter classic = new ClassicPrinter();
    private UsbPrinter usb;
    /** Kept so the print preview's WebView isn't thrown away while Android prepares the print. */
    private WebView printView;

    @Override
    public void load() {
        usb = new UsbPrinter(getContext());
        getBridge().executeOnMainThread(this::drawUnderCameraHole);
    }

    /**
     * Older Android WebViews (before version 140) can't draw beside the camera hole: Capacitor
     * then pads the whole app, which leaves an empty strip down one side when the phone is
     * turned sideways. Here the app draws there too, and the page is told how wide the hole
     * area is (--safe-area-inset-left / -right) so no button sits under it.
     * Status bar, navigation bar and keyboard are handled exactly as before.
     */
    private void drawUnderCameraHole() {
        if (webViewMajor() >= 140) return; // new WebViews already do this themselves
        final android.view.View decor = getActivity().getWindow().getDecorView();
        final float density = getContext().getResources().getDisplayMetrics().density;
        androidx.core.view.ViewCompat.setOnApplyWindowInsetsListener(decor, (v, insets) -> {
            androidx.core.graphics.Insets bars = insets.getInsets(androidx.core.view.WindowInsetsCompat.Type.systemBars());
            androidx.core.graphics.Insets cut = insets.getInsets(androidx.core.view.WindowInsetsCompat.Type.displayCutout());
            androidx.core.graphics.Insets ime = insets.getInsets(androidx.core.view.WindowInsetsCompat.Type.ime());
            boolean keyboard = insets.isVisible(androidx.core.view.WindowInsetsCompat.Type.ime());
            v.setPadding(bars.left, Math.max(bars.top, cut.top), bars.right, keyboard ? ime.bottom : Math.max(bars.bottom, cut.bottom));
            float left = Math.max(0, cut.left - bars.left) / density;
            float right = Math.max(0, cut.right - bars.right) / density;
            String js = "(function(s){s.setProperty('--safe-area-inset-top','0px');s.setProperty('--safe-area-inset-bottom','0px');"
                + "s.setProperty('--safe-area-inset-left','" + left + "px');s.setProperty('--safe-area-inset-right','" + right + "px');})(document.documentElement.style)";
            if (getBridge().getWebView() != null) getBridge().getWebView().evaluateJavascript(js, null);
            return new androidx.core.view.WindowInsetsCompat.Builder(insets)
                .setInsets(androidx.core.view.WindowInsetsCompat.Type.systemBars() | androidx.core.view.WindowInsetsCompat.Type.displayCutout(), androidx.core.graphics.Insets.NONE)
                .build();
        });
        androidx.core.view.ViewCompat.requestApplyInsets(decor);
    }

    /** The page asks again for the camera-hole sizes (after it has loaded, or turned). */
    @PluginMethod
    public void refreshInsets(PluginCall call) {
        getBridge().executeOnMainThread(() -> {
            androidx.core.view.ViewCompat.requestApplyInsets(getActivity().getWindow().getDecorView());
            call.resolve();
        });
    }

    private int webViewMajor() {
        try {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return 0;
            android.content.pm.PackageInfo info = WebView.getCurrentWebViewPackage();
            if (info == null || info.versionName == null) return 0;
            return Integer.parseInt(info.versionName.split("\\.")[0]);
        } catch (Exception e) {
            return 0;
        }
    }

    @Override
    protected void handleOnDestroy() {
        classic.close();
        worker.shutdown();
    }

    /* ─────────────────────────── Bluetooth classic ─────────────────────────── */

    /** On Android 12+ the "Nearby devices" permission is needed; older phones have it at install. */
    private boolean needsBluetoothPermission() {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && getPermissionState("bluetooth") != PermissionState.GRANTED;
    }

    private BluetoothAdapter adapter() {
        BluetoothManager m = (BluetoothManager) getContext().getSystemService(Context.BLUETOOTH_SERVICE);
        return m == null ? null : m.getAdapter();
    }

    /**
     * Paint the strips behind the status bar and the navigation bar in the app's own
     * background colour (older Android WebViews can't draw there themselves, so the
     * window shows through – dark grey by default).
     */
    @PluginMethod
    public void setWindowColor(PluginCall call) {
        final String color = call.getString("color", "#ffffff");
        getBridge().executeOnMainThread(() -> {
            try {
                int c = Color.parseColor(color);
                Window w = getActivity().getWindow();
                w.getDecorView().setBackgroundColor(c);
                w.setBackgroundDrawable(new android.graphics.drawable.ColorDrawable(c));
                call.resolve();
            } catch (Exception e) {
                call.reject(e.getMessage());
            }
        });
    }

    @PluginMethod
    public void listPaired(PluginCall call) {
        if (needsBluetoothPermission()) {
            requestPermissionForAlias("bluetooth", call, "afterBluetoothPermission");
            return;
        }
        doListPaired(call);
    }

    @PluginMethod
    public void classicWrite(PluginCall call) {
        if (needsBluetoothPermission()) {
            requestPermissionForAlias("bluetooth", call, "afterBluetoothPermission");
            return;
        }
        doClassicWrite(call);
    }

    @PermissionCallback
    private void afterBluetoothPermission(PluginCall call) {
        if (getPermissionState("bluetooth") != PermissionState.GRANTED) {
            call.reject("Permission for Nearby devices was not given. Allow it in Settings > Apps > this app > Permissions.", "permission");
            return;
        }
        if ("listPaired".equals(call.getMethodName())) doListPaired(call);
        else doClassicWrite(call);
    }

    @SuppressWarnings("MissingPermission")
    private void doListPaired(PluginCall call) {
        BluetoothAdapter a = adapter();
        if (a == null) {
            call.reject("This phone has no Bluetooth.", "unavailable");
            return;
        }
        JSArray list = new JSArray();
        try {
            Set<BluetoothDevice> bonded = a.getBondedDevices();
            if (bonded != null) {
                for (BluetoothDevice d : bonded) {
                    BluetoothClass c = d.getBluetoothClass();
                    // Printers report the "imaging" device class. (Not the "rendering" service bit:
                    // headphones and speakers set that too.) Some cheap printers report nothing,
                    // so the name counts as well.
                    String n = d.getName() == null ? "" : d.getName().toLowerCase();
                    boolean printer = (c != null && c.getMajorDeviceClass() == BluetoothClass.Device.Major.IMAGING)
                        || n.contains("print") || n.contains("pos") || n.matches(".*\\b(pt|xp|mpt|rpp|tp)-?\\d.*");
                    JSObject o = new JSObject();
                    o.put("name", d.getName() == null ? d.getAddress() : d.getName());
                    o.put("address", d.getAddress());
                    o.put("printer", printer);
                    list.put(o);
                }
            }
        } catch (SecurityException e) {
            call.reject("Permission for Nearby devices was not given.", "permission");
            return;
        }
        JSObject res = new JSObject();
        res.put("devices", list);
        res.put("enabled", a.isEnabled());
        call.resolve(res);
    }

    private void doClassicWrite(PluginCall call) {
        final String address = call.getString("address");
        final byte[] data = decode(call);
        if (address == null || data == null) return;
        final int chunk = call.getInt("chunkSize", 512);
        final int delay = call.getInt("delayMs", 5);
        final BluetoothAdapter a = adapter();
        if (a == null) {
            call.reject("This phone has no Bluetooth.", "unavailable");
            return;
        }
        if (!a.isEnabled()) {
            call.reject("Bluetooth is off. Switch it on and try again.", "disabled");
            return;
        }
        worker.execute(() -> {
            try {
                classic.write(a, address, data, chunk, delay);
                call.resolve();
            } catch (Exception e) {
                call.reject("Could not connect to the printer: " + e.getMessage(), "connect", e);
            }
        });
    }

    @PluginMethod
    public void classicDisconnect(PluginCall call) {
        worker.execute(() -> {
            classic.close();
            call.resolve();
        });
    }

    /* ─────────────────────────── USB ─────────────────────────── */

    @PluginMethod
    public void listUsb(PluginCall call) {
        JSObject res = new JSObject();
        res.put("devices", usb.list());
        call.resolve(res);
    }

    @PluginMethod
    public void usbWrite(PluginCall call) {
        final String id = call.getString("id");
        final byte[] data = decode(call);
        if (id == null || data == null) return;
        // Asking for USB permission shows a dialog; the write continues when the owner taps OK.
        usb.withPermission(id, (granted, error) -> {
            if (!granted) {
                call.reject(error != null ? error : "USB permission was not given.", "permission");
                return;
            }
            worker.execute(() -> {
                try {
                    usb.write(id, data);
                    call.resolve();
                } catch (Exception e) {
                    call.reject("USB printer error: " + e.getMessage(), "usb", e);
                }
            });
        });
    }

    /* ─────────────────────────── WiFi / network ─────────────────────────── */

    @PluginMethod
    public void tcpWrite(PluginCall call) {
        final String host = call.getString("host");
        final byte[] data = decode(call);
        if (host == null || data == null) {
            if (host == null) call.reject("No printer address.");
            return;
        }
        final int port = call.getInt("port", 9100);
        final int timeout = call.getInt("timeoutMs", 6000);
        worker.execute(() -> {
            try (Socket socket = new Socket()) {
                socket.connect(new InetSocketAddress(host, port), timeout);
                socket.setSoTimeout(timeout);
                OutputStream out = socket.getOutputStream();
                out.write(data);
                out.flush();
                // Give the printer a moment to take the data before closing.
                Thread.sleep(150);
                call.resolve();
            } catch (java.net.SocketTimeoutException e) {
                call.reject("timeout", "timeout", e);
            } catch (Exception e) {
                call.reject("Could not reach the WiFi printer: " + e.getMessage(), "connect", e);
            }
        });
    }

    /* ─────────────────────────── Android print screen ─────────────────────────── */

    @PluginMethod
    public void printHtml(PluginCall call) {
        final String html = call.getString("html");
        final String name = call.getString("name", "Slips");
        if (html == null) {
            call.reject("Nothing to print.");
            return;
        }
        getActivity().runOnUiThread(() -> {
            WebView view = new WebView(getActivity());
            printView = view;
            view.setWebViewClient(new WebViewClient() {
                private boolean started = false;

                @Override
                public void onPageFinished(WebView v, String url) {
                    if (started) return;
                    started = true;
                    PrintManager pm = (PrintManager) getActivity().getSystemService(Context.PRINT_SERVICE);
                    if (pm == null) {
                        call.reject("This phone can't print.");
                        return;
                    }
                    PrintDocumentAdapter adapter = v.createPrintDocumentAdapter(name);
                    pm.print(name, adapter, new PrintAttributes.Builder().build());
                    call.resolve();
                }
            });
            view.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null);
        });
    }

    /* ─────────────────────────── helpers ─────────────────────────── */

    /** Read the "data" option (base64). Rejects the call and returns null if it's missing. */
    private byte[] decode(PluginCall call) {
        String b64 = call.getString("data");
        if (b64 == null) {
            call.reject("No data to print.");
            return null;
        }
        try {
            return Base64.decode(b64, Base64.DEFAULT);
        } catch (IllegalArgumentException e) {
            call.reject("The print data is damaged.");
            return null;
        }
    }
}
