import SwiftUI
import Combine
import Network

// Pantalla «Sin conexión» (Juan, 26 dic 2026). La app carga otrofestiv.app: si al
// abrir no hay señal, el WebView quedaba en negro, sin explicación ni salida.
// Solo aparece si todavía NO se vio ninguna página: con la app ya abierta, perder
// la señal no tapa nada. Vuelve a intentar sola cuando regresa la red.
final class Conexion: ObservableObject {
    @Published var sinRed = false
    @Published var probando = false
    var reintentar: () -> Void = {}
    private let monitor = NWPathMonitor()

    init() {
        monitor.pathUpdateHandler = { [weak self] path in
            guard path.status == .satisfied else { return }
            DispatchQueue.main.async { if self?.sinRed == true { self?.probar() } }
        }
        monitor.start(queue: .global(qos: .utility))
    }
    deinit { monitor.cancel() }

    func probar() {
        guard !probando else { return }
        probando = true
        reintentar()
    }
    func fallo() { sinRed = true; probando = false }
    func cargo() { sinRed = false; probando = false }
}

struct SinConexionView: View {
    @ObservedObject var conexion: Conexion

    // Mismos valores que la web (index.html): --bg, --white, --amber, --amber-cta.
    private static let blanco = Color(red: 0.941, green: 0.929, blue: 0.910)
    private static let ambar = Color(red: 0.961, green: 0.620, blue: 0.043)
    private static let cta = LinearGradient(stops: [
        .init(color: Color(red: 0.984, green: 0.749, blue: 0.141), location: 0),
        .init(color: ambar, location: 0.58),
        .init(color: Color(red: 0.910, green: 0.592, blue: 0.035), location: 1),
    ], startPoint: .top, endPoint: .bottom)

    var body: some View {
        VStack(spacing: 0) {
            Text("\(Text(verbatim: "Otro").foregroundStyle(Self.blanco))\(Text(verbatim: "festiv").foregroundStyle(Self.ambar))")
                .font(.custom("PlusJakartaSans-ExtraBold", size: 26)).tracking(-0.8)
                .accessibilityLabel("Otrofestiv")
                .padding(.bottom, 40)
            Text("sin_conexion_titulo")
                .font(.custom("PlusJakartaSans-ExtraBold", size: 20)).tracking(-0.4)
                .foregroundStyle(Self.blanco)
                .accessibilityAddTraits(.isHeader)
            Text("sin_conexion_texto")
                .font(.custom("PlusJakartaSans-Regular", size: 14)).lineSpacing(3)
                .foregroundStyle(Self.blanco.opacity(0.65))
                .padding(.top, 8).padding(.bottom, 32)
            Button { conexion.probar() } label: {
                ZStack {
                    Text("sin_conexion_boton")
                        .font(.custom("PlusJakartaSans-Bold", size: 14)).tracking(0.3)
                        .foregroundStyle(.black).opacity(conexion.probando ? 0 : 1)
                    if conexion.probando { ProgressView().tint(.black) }
                }
                .frame(maxWidth: 300, minHeight: 44)
                .background(Self.cta, in: Capsule())
            }
            .buttonStyle(.plain)
            .disabled(conexion.probando)
        }
        .multilineTextAlignment(.center)
        .padding(.horizontal, 32)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(red: 0.039, green: 0.039, blue: 0.039).ignoresSafeArea())
    }
}
