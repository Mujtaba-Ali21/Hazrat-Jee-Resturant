package com.mjttech.posprinter;

import android.annotation.SuppressLint;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothSocket;

import java.io.IOException;
import java.io.OutputStream;
import java.lang.reflect.Method;
import java.util.UUID;

/**
 * Connection to a Bluetooth "classic" printer (the kind you pair in Android's
 * Bluetooth settings – most cheap 58 mm printers are like this).
 *
 * It uses the "serial port" profile (SPP). The connection is kept open
 * between prints because connecting takes 1–3 seconds; if the printer was
 * switched off meanwhile, we reconnect once and try again.
 *
 * Only called from the plugin's single background thread.
 */
@SuppressLint("MissingPermission") // the plugin checks the permission before calling us
class ClassicPrinter {

    /** The standard "serial port" id every SPP printer uses. */
    private static final UUID SPP = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB");

    private BluetoothSocket socket;
    private OutputStream out;
    private String address;

    void write(BluetoothAdapter adapter, String address, byte[] data, int chunk, int delayMs) throws IOException, InterruptedException {
        if (socket == null || !socket.isConnected() || !address.equals(this.address)) {
            close();
            connect(adapter, address);
        }
        try {
            send(data, chunk, delayMs);
        } catch (IOException first) {
            // Probably the printer was switched off and on: reconnect and try once more.
            close();
            connect(adapter, address);
            send(data, chunk, delayMs);
        }
    }

    private void send(byte[] data, int chunk, int delayMs) throws IOException, InterruptedException {
        int size = Math.max(16, chunk);
        for (int i = 0; i < data.length; i += size) {
            out.write(data, i, Math.min(size, data.length - i));
            out.flush();
            // Small pause so cheap printers with tiny memory don't lose bytes.
            if (delayMs > 0) Thread.sleep(delayMs);
        }
    }

    private void connect(BluetoothAdapter adapter, String address) throws IOException {
        // Searching for devices slows connections down a lot – stop it.
        adapter.cancelDiscovery();
        BluetoothDevice device = adapter.getRemoteDevice(address);
        IOException last = null;

        // Some printers only accept one of these ways of connecting, so try all three.
        for (int attempt = 0; attempt < 3; attempt++) {
            BluetoothSocket s = null;
            try {
                if (attempt == 0) s = device.createRfcommSocketToServiceRecord(SPP);
                else if (attempt == 1) s = device.createInsecureRfcommSocketToServiceRecord(SPP);
                else {
                    // Old trick for printers that don't announce the serial service properly: channel 1.
                    Method m = device.getClass().getMethod("createRfcommSocket", int.class);
                    s = (BluetoothSocket) m.invoke(device, 1);
                }
                if (s == null) continue;
                s.connect();
                socket = s;
                out = s.getOutputStream();
                this.address = address;
                return;
            } catch (IOException e) {
                last = e;
                closeQuietly(s);
            } catch (Exception e) {
                last = new IOException(e.getMessage(), e);
                closeQuietly(s);
            }
        }
        throw last != null ? last : new IOException("Could not connect");
    }

    void close() {
        try {
            if (out != null) out.close();
        } catch (IOException ignored) {
        }
        closeQuietly(socket);
        out = null;
        socket = null;
        address = null;
    }

    private static void closeQuietly(BluetoothSocket s) {
        if (s == null) return;
        try {
            s.close();
        } catch (IOException ignored) {
        }
    }
}
