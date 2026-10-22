package com.mjttech.posprinter;

import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.hardware.usb.UsbConstants;
import android.hardware.usb.UsbDevice;
import android.hardware.usb.UsbDeviceConnection;
import android.hardware.usb.UsbEndpoint;
import android.hardware.usb.UsbInterface;
import android.hardware.usb.UsbManager;
import android.os.Build;

import androidx.core.content.ContextCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;

import java.io.IOException;

/**
 * USB receipt printers, plugged into the phone with an OTG adapter.
 *
 * A printer is any USB device with a "printer" interface (class 7), or – for
 * printers that don't say what they are – any interface that accepts bulk data.
 * Android asks the owner once for permission to use the device.
 */
class UsbPrinter {

    interface PermissionResult {
        void done(boolean granted, String error);
    }

    private static final String ACTION = "com.mjttech.posprinter.USB_PERMISSION";
    private final Context context;
    private final UsbManager manager;

    UsbPrinter(Context context) {
        this.context = context.getApplicationContext();
        this.manager = (UsbManager) context.getSystemService(Context.USB_SERVICE);
    }

    /** USB devices plugged in now that look like printers. */
    JSArray list() {
        JSArray out = new JSArray();
        if (manager == null) return out;
        for (UsbDevice d : manager.getDeviceList().values()) {
            if (findOut(d) == null) continue;
            JSObject o = new JSObject();
            String name = d.getProductName();
            if (name == null) name = d.getManufacturerName();
            o.put("id", d.getDeviceName());
            o.put("name", name == null ? "USB printer" : name);
            o.put("vendorId", d.getVendorId());
            o.put("productId", d.getProductId());
            out.put(o);
        }
        return out;
    }

    /** Make sure we may use the device (shows Android's dialog the first time). */
    void withPermission(String id, PermissionResult result) {
        UsbDevice d = manager == null ? null : manager.getDeviceList().get(id);
        if (d == null) {
            result.done(false, "The USB printer is not plugged in.");
            return;
        }
        if (manager.hasPermission(d)) {
            result.done(true, null);
            return;
        }
        BroadcastReceiver receiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context c, Intent intent) {
                if (!ACTION.equals(intent.getAction())) return;
                try {
                    context.unregisterReceiver(this);
                } catch (IllegalArgumentException ignored) {
                }
                boolean granted = intent.getBooleanExtra(UsbManager.EXTRA_PERMISSION_GRANTED, false);
                result.done(granted, granted ? null : "USB permission was not given.");
            }
        };
        ContextCompat.registerReceiver(context, receiver, new IntentFilter(ACTION), ContextCompat.RECEIVER_NOT_EXPORTED);
        // The intent must name our app (Android 14+) and be mutable so Android can add the answer to it.
        Intent intent = new Intent(ACTION).setPackage(context.getPackageName());
        int flags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S ? PendingIntent.FLAG_MUTABLE : 0;
        PendingIntent pi = PendingIntent.getBroadcast(context, 0, intent, flags);
        manager.requestPermission(d, pi);
    }

    /** Send the bytes and let go of the device again. */
    void write(String id, byte[] data) throws IOException {
        UsbDevice d = manager.getDeviceList().get(id);
        if (d == null) throw new IOException("The USB printer is not plugged in.");
        Found f = findOut(d);
        if (f == null) throw new IOException("This USB device doesn't accept print data.");
        UsbDeviceConnection conn = manager.openDevice(d);
        if (conn == null) throw new IOException("Could not open the USB printer.");
        try {
            if (!conn.claimInterface(f.intf, true)) throw new IOException("The USB printer is busy.");
            int step = 16 * 1024;
            for (int i = 0; i < data.length; i += step) {
                int len = Math.min(step, data.length - i);
                int sent = conn.bulkTransfer(f.out, data, i, len, 5000);
                if (sent < 0) throw new IOException("The USB printer stopped answering.");
            }
            conn.releaseInterface(f.intf);
        } finally {
            conn.close();
        }
    }

    private static class Found {
        final UsbInterface intf;
        final UsbEndpoint out;

        Found(UsbInterface intf, UsbEndpoint out) {
            this.intf = intf;
            this.out = out;
        }
    }

    /** Find the endpoint we send print data to – printer-class interfaces first. */
    private static Found findOut(UsbDevice d) {
        Found any = null;
        for (int i = 0; i < d.getInterfaceCount(); i++) {
            UsbInterface intf = d.getInterface(i);
            for (int e = 0; e < intf.getEndpointCount(); e++) {
                UsbEndpoint ep = intf.getEndpoint(e);
                if (ep.getType() == UsbConstants.USB_ENDPOINT_XFER_BULK && ep.getDirection() == UsbConstants.USB_DIR_OUT) {
                    if (intf.getInterfaceClass() == UsbConstants.USB_CLASS_PRINTER) return new Found(intf, ep);
                    if (any == null && intf.getInterfaceClass() != UsbConstants.USB_CLASS_MASS_STORAGE) any = new Found(intf, ep);
                }
            }
        }
        return any;
    }
}
