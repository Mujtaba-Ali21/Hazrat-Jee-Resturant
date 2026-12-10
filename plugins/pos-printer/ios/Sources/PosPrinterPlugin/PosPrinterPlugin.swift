import Foundation
import Capacitor
import Network
import UIKit

/**
 * PosPrinter – the app's own printer plugin for iPhone.
 *
 * iPhone can print to:
 *   • Bluetooth LE printers  – done by the Bluetooth LE plugin, not here
 *   • WiFi / network printers – tcpWrite (raw TCP, usually port 9100)
 *   • AirPrint printers       – printHtml (the iPhone print screen)
 *
 * Bluetooth "classic" and USB printers can't be used on iPhone: Apple only
 * allows them for certified (MFi) accessories. Those calls explain that.
 */
@objc(PosPrinterPlugin)
public class PosPrinterPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "PosPrinterPlugin"
    public let jsName = "PosPrinter"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "listPaired", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "classicWrite", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "classicDisconnect", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "listUsb", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "usbWrite", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "tcpWrite", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "printHtml", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setWindowColor", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "refreshInsets", returnType: CAPPluginReturnPromise)
    ]

    /** All network work happens on this queue, one job at a time. */
    private let queue = DispatchQueue(label: "com.mjttech.posprinter.tcp")

    // MARK: - Not possible on iPhone

    /// iPhone draws the app under the status bar already – nothing to do.
    @objc func setWindowColor(_ call: CAPPluginCall) {
        call.resolve()
    }

    /// iPhone: safe areas come from the web view itself.
    @objc func refreshInsets(_ call: CAPPluginCall) {
        call.resolve()
    }

    @objc func listPaired(_ call: CAPPluginCall) {
        call.unavailable("iPhone can't use Bluetooth classic printers. Choose \"Bluetooth\" (LE) or WiFi instead.")
    }

    @objc func classicWrite(_ call: CAPPluginCall) {
        call.unavailable("iPhone can't use Bluetooth classic printers. Choose \"Bluetooth\" (LE) or WiFi instead.")
    }

    @objc func classicDisconnect(_ call: CAPPluginCall) {
        call.resolve()
    }

    @objc func listUsb(_ call: CAPPluginCall) {
        call.resolve(["devices": []])
    }

    @objc func usbWrite(_ call: CAPPluginCall) {
        call.unavailable("iPhone can't use USB receipt printers.")
    }

    // MARK: - WiFi / network printers

    @objc func tcpWrite(_ call: CAPPluginCall) {
        guard let host = call.getString("host"), !host.isEmpty else {
            call.reject("No printer address.")
            return
        }
        guard let b64 = call.getString("data"), let data = Data(base64Encoded: b64) else {
            call.reject("No data to print.")
            return
        }
        let portNumber = call.getInt("port") ?? 9100
        let timeout = Double(call.getInt("timeoutMs") ?? 6000) / 1000.0
        guard let port = NWEndpoint.Port(rawValue: UInt16(clamping: portNumber)) else {
            call.reject("Wrong port number.")
            return
        }

        let connection = NWConnection(host: NWEndpoint.Host(host), port: port, using: .tcp)
        var finished = false

        // Every callback below runs on `queue`, so `finished` needs no lock.
        func finish(_ error: String?) {
            if finished { return }
            finished = true
            connection.cancel()
            if let error = error {
                call.reject(error, error == "timeout" ? "timeout" : "connect")
            } else {
                call.resolve()
            }
        }

        connection.stateUpdateHandler = { state in
            switch state {
            case .ready:
                connection.send(content: data, completion: .contentProcessed({ error in
                    if let error = error {
                        finish("Could not send to the WiFi printer: \(error.localizedDescription)")
                    } else {
                        // Give the printer a moment to take the data before closing.
                        self.queue.asyncAfter(deadline: .now() + 0.2) { finish(nil) }
                    }
                }))
            case .failed(let error):
                finish("Could not reach the WiFi printer: \(error.localizedDescription)")
            case .waiting(let error):
                // The first time, iPhone asks "Allow local network access?" – the answer comes
                // later, so we only give up on timeout (see below) instead of here.
                if case .posix(let code) = error, code == .ECONNREFUSED {
                    finish("The printer refused the connection. Check the port number (usually 9100).")
                }
            default:
                break
            }
        }
        connection.start(queue: queue)
        queue.asyncAfter(deadline: .now() + timeout) { finish("timeout") }
    }

    // MARK: - AirPrint (the iPhone print screen)

    @objc func printHtml(_ call: CAPPluginCall) {
        guard let html = call.getString("html") else {
            call.reject("Nothing to print.")
            return
        }
        let name = call.getString("name") ?? "Slips"
        DispatchQueue.main.async {
            let info = UIPrintInfo(dictionary: nil)
            info.outputType = .general
            info.jobName = name

            let controller = UIPrintInteractionController.shared
            controller.printInfo = info
            controller.printFormatter = UIMarkupTextPrintFormatter(markupText: html)

            let done: UIPrintInteractionController.CompletionHandler = { _, completed, error in
                if let error = error {
                    call.reject(error.localizedDescription)
                } else if completed {
                    call.resolve()
                } else {
                    call.reject("Printing was cancelled.", "cancelled")
                }
            }
            // iPad shows the print screen as a pop-over, which needs a place to point at.
            if UIDevice.current.userInterfaceIdiom == .pad, let view = self.bridge?.viewController?.view {
                let rect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
                controller.present(from: rect, in: view, animated: true, completionHandler: done)
            } else {
                controller.present(animated: true, completionHandler: done)
            }
        }
    }
}
