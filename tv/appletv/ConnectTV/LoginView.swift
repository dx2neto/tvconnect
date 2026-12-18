import SwiftUI

struct LoginView: View {
    @EnvironmentObject var model: AppModel
    @State private var user = ""
    @State private var pass = ""

    var body: some View {
        VStack(spacing: 36) {
            Image("Logo").resizable().scaledToFit().frame(width: 520)
            Text("Entre com o usuário e a senha da sua assinatura Connect TV")
                .font(.title3)
                .foregroundStyle(.secondary)
            VStack(spacing: 24) {
                TextField("Usuário", text: $user)
                    .textContentType(.username)
                    .autocorrectionDisabled()
                    .textInputAutocapitalization(.never)
                SecureField("Senha", text: $pass)
                    .textContentType(.password)
            }
            .frame(width: 760)
            Button {
                Task {
                    await model.signIn(user: user, pass: pass)
                    if model.phase == .home { pass = "" }
                }
            } label: {
                HStack(spacing: 20) {
                    if model.busy { ProgressView() }
                    Text(model.busy ? "Entrando…" : "Entrar")
                }
                .frame(width: 400)
            }
            .disabled(model.busy)
            if let e = model.errorMessage {
                Text(e).font(.headline).foregroundStyle(Theme.pink)
            }
            Text("Exclusivo para assinantes Connect Telecom · Privacidade: tvconnect.com.br/privacidade")
                .font(.footnote)
                .foregroundStyle(.secondary)
                .padding(.top, 40)
        }
        .padding(80)
        .onAppear { if user.isEmpty { user = model.savedUser } }
    }
}
